/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { Express, Request, Response } from 'express';
import { validatePrefix } from '../config/constants';
import {
  currentDbConfig,
  DbAdapter,
  decryptTicketClientJson,
  formatDbDiagnostic,
  openConnection,
  qId,
  requireDbAuthIfUsersExist,
  requireRole,
} from '../classes/DatabaseManager';
import { safeJsonParse } from '../classes/ZipUtils';
import { cacheManager } from '../classes/CacheManager';
import {
  createRateLimiter,
  extractClientIp,
  generateTrackingToken,
  hashTrackingToken,
  requireCsrfToken,
  safeFetchOutbound,
  sanitizeInlineSvgDataUrl,
  verifyWebhookHmacSha512AntiReplay,
} from '../classes/SecurityGuard';
import { logger } from '../classes/Logger';

const publicLimiter = createRateLimiter({
  name: 'public_api',
  windowMs: 60 * 1000,
  maxRequests: 60,
  blockDurationMs: 2 * 60 * 1000,
});

const trackingLimiter = createRateLimiter({
  name: 'public_track',
  windowMs: 5 * 60 * 1000,
  maxRequests: 15,
  blockDurationMs: 15 * 60 * 1000,
});

const signDevisLimiter = createRateLimiter({
  name: 'public_sign_devis',
  windowMs: 10 * 60 * 1000,
  maxRequests: 5,
  blockDurationMs: 30 * 60 * 1000,
});

const trackMissBuckets = new Map<string, { misses: number; resetAt: number }>();

async function applyProgressiveTrackMissDelay(ip: string): Promise<void> {
  const now = Date.now();
  const entry = trackMissBuckets.get(ip);
  const misses = entry && entry.resetAt > now ? entry.misses + 1 : 1;
  trackMissBuckets.set(ip, { misses, resetAt: now + 10 * 60 * 1000 });
  if (trackMissBuckets.size > 2000) {
    for (const [k, v] of trackMissBuckets.entries()) {
      if (v.resetAt <= now) trackMissBuckets.delete(k);
    }
  }
  if (misses >= 3) {
    const delayMs = Math.min(2500, (misses - 2) * 350);
    await new Promise((r) => setTimeout(r, delayMs));
  }
}

function timingSafeTextEqual(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function extractTrackingTokenFromRequest(req: Request): string {
  const hdr = req.headers['x-tracking-token'];
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  if (
    req.method.toUpperCase() === 'POST' &&
    typeof req.body?.trackingToken === 'string' &&
    req.body.trackingToken.trim()
  ) {
    return req.body.trackingToken.trim();
  }
  return '';
}

function isTrackingTokenValid(req: Request, ticketRow: any, devisData: any): boolean {
  const storedHash = String(ticketRow?.tracking_token_hash || devisData?.trackingTokenHash || '').trim();
  const providedToken = extractTrackingTokenFromRequest(req);
  const requireToken = process.env.savapp_TRACK_REQUIRE_TOKEN !== 'false' || Boolean(storedHash);
  if (!requireToken) return true;
  if (!providedToken || providedToken.length < 22) return false;
  if (storedHash) {
    return timingSafeTextEqual(hashTrackingToken(providedToken), storedHash);
  }
  // When no per-ticket token hash exists yet, deny access.
  // Never derive a secret from the business ticket code alone.
  return false;
}

function sanitizePublicDevis(devisData: any, ticketCode: string, createdAt: string) {
  if (!devisData) return null;
  return {
    devisNumber: devisData.devisNumber || `DEV-${String(ticketCode).replace('SAV-', '')}`,
    issuedAt: devisData.issuedAt || createdAt || new Date().toISOString(),
    validUntil: devisData.validUntil || '',
    status: devisData.status || 'pending_signature',
    signedAt: devisData.signedAt || null,
    clientSignatureSvg: devisData.clientSignatureSvg || null,
  };
}

const LEGAL_FORM_MAP: Record<string, string> = {
  '1000': 'Entrepreneur individuel / Auto-entrepreneur',
  '5410': 'SARL',
  '5498': 'EURL',
  '5499': 'SARL',
  '5599': 'SA',
  '5710': 'SAS',
  '5720': 'SASU',
  '5202': 'SNC',
  '5308': 'SCS',
  '6540': 'SCI',
  '9220': 'Association loi 1901',
  '9221': "Association reconnue d'utilité publique",
};

const toProperCaseFr = (raw: unknown): string => {
  const str = String(raw || '').trim();
  if (!str) return '';
  return str
    .toLowerCase()
    .split(' ')
    .map((word) =>
      word
        ? word
            .split('-')
            .map((part) => {
              if (!part) return '';
              const aposIdx = part.indexOf("'");
              if (aposIdx > 0 && aposIdx < part.length - 1) {
                return part.slice(0, aposIdx + 1) + part.charAt(aposIdx + 1).toUpperCase() + part.slice(aposIdx + 2);
              }
              return part.charAt(0).toUpperCase() + part.slice(1);
            })
            .join('-')
        : ''
    )
    .join(' ');
};

const computeFrTvaIntracom = (siren: string): string => {
  const clean = siren.replace(/\D/g, '');
  if (clean.length !== 9) return '';
  const num = Number(clean);
  if (!Number.isFinite(num)) return '';
  const key = (12 + 3 * (num % 97)) % 97;
  return `FR${String(key).padStart(2, '0')}${clean}`;
};

export function registerPublicRoutes(app: Express) {
  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok' });
  });

  app.get('/api/v1/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok' });
  });

  const companySearchInFlight = new Map<
    string,
    Promise<{ ok: true; results: any[] } | { ok: false; status: number; message: string }>
  >();
  let lastCompanyUpstreamAt = 0;

  const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  app.get('/api/v1/companies/search', publicLimiter, async (req: Request, res: Response) => {
    const rawQuery = String(req.query.q || '').trim();
    const digitsOnly = rawQuery.replace(/\s+/g, '');
    const isNumericLookup = /^\d{9,14}$/.test(digitsOnly);
    const effectiveQuery = isNumericLookup ? digitsOnly : rawQuery;

    if (effectiveQuery.length < 2) {
      res.json({ success: true, results: [] });
      return;
    }

    const cacheKey = `q:${effectiveQuery.toLowerCase()}`;
    const cached = cacheManager.get<any[]>('companies_api', cacheKey);
    if (cached) {
      res.setHeader('ETag', cached.etag);
      res.setHeader('X-savapp-Cache', 'HIT');
      if (req.headers['if-none-match'] === cached.etag) {
        res.status(304).end();
        return;
      }
      res.json({ success: true, results: cached.payload, cached: true });
      return;
    }

    let pending = companySearchInFlight.get(cacheKey);
    if (!pending) {
      const createdPending = (async () => {
        const url = `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(effectiveQuery)}&per_page=8`;

        const attemptFetch = async (): Promise<globalThis.Response> => {
          const waitGap = Math.max(0, 180 - (Date.now() - lastCompanyUpstreamAt));
          if (waitGap > 0) await sleepMs(waitGap);
          lastCompanyUpstreamAt = Date.now();

          return await safeFetchOutbound(url, {
            allowedHosts: ['recherche-entreprises.api.gouv.fr'],
            allowHttp: false,
            timeoutMs: 7000,
            headers: {
              Accept: 'application/json',
              'User-Agent': 'savapp-Atelier/2.7 (recherche-entreprises-integration)',
            },
          });
        };

        try {
          let upstream = await attemptFetch();

          if (upstream.status === 429) {
            const retryAfterSec = Number(upstream.headers.get('retry-after') || '0');
            const backoffMs =
              Number.isFinite(retryAfterSec) && retryAfterSec > 0
                ? Math.min(1800, Math.max(350, retryAfterSec * 1000))
                : 850;
            await sleepMs(backoffMs);
            upstream = await attemptFetch();
          }

          if (!upstream.ok) {
            return {
              ok: false as const,
              status: upstream.status,
              message:
                upstream.status === 429
                  ? "L'annuaire data.gouv.fr limite temporairement les requêtes (429). Veuillez patienter quelques secondes."
                  : `Service data.gouv.fr indisponible (${upstream.status}).`,
            };
          }

          const payload: any = await upstream.json();
          const rawResults = Array.isArray(payload?.results) ? payload.results : [];

          const results = rawResults.map((r: any) => {
            const matchedEtab =
              Array.isArray(r.matching_etablissements) && r.matching_etablissements.length > 0
                ? r.matching_etablissements[0]
                : null;
            const etab = matchedEtab || r.siege || {};
            const siren = String(r.siren || '').trim();
            const siret = String(etab.siret || r.siege?.siret || '').trim();
            const postalCode = String(etab.code_postal || '').trim();
            const city = toProperCaseFr(etab.libelle_commune || '');

            const streetParts = [etab.numero_voie, etab.indice_repetition, etab.type_voie, etab.libelle_voie]
              .filter(Boolean)
              .map((v: any) => String(v).trim())
              .join(' ');

            let streetAddress = toProperCaseFr(streetParts);
            if (!streetAddress && etab.adresse) {
              let fallback = String(etab.adresse).trim();
              if (postalCode) {
                const cpIdx = fallback.indexOf(postalCode);
                if (cpIdx > 0) fallback = fallback.slice(0, cpIdx).trim();
              }
              streetAddress = toProperCaseFr(fallback);
            }

            const addressComplement = toProperCaseFr(etab.complement_adresse || '');
            const commercialName = String(
              etab.nom_commercial || (Array.isArray(etab.liste_enseignes) ? etab.liste_enseignes[0] : '') || ''
            ).trim();
            const legalName = String(r.nom_raison_sociale || r.nom_complet || '').trim();
            const displayName =
              commercialName && !legalName.toLowerCase().includes(commercialName.toLowerCase())
                ? `${legalName} (${commercialName})`
                : legalName || commercialName;

            const natureCode = String(r.nature_juridique || '').trim();
            const legalForm = LEGAL_FORM_MAP[natureCode] || (natureCode ? `Forme ${natureCode}` : '');
            const dirigeants = Array.isArray(r.dirigeants) ? r.dirigeants : [];
            const physicalLeader = dirigeants.find((d: any) => d?.type_dirigeant === 'personne physique') || dirigeants[0];
            const dirigeantFirstName = physicalLeader?.prenoms
              ? toProperCaseFr(String(physicalLeader.prenoms).split(/[,\s]+/)[0])
              : '';
            const dirigeantLastName = physicalLeader?.nom ? toProperCaseFr(String(physicalLeader.nom)) : '';
            const etatAdministratif = String(etab.etat_administratif || r.etat_administratif || 'A').trim();

            return {
              siren,
              siret,
              name: displayName,
              commercialName: commercialName || legalName,
              legalForm,
              nafCode: String(r.activite_principale || etab.activite_principale || '').trim(),
              address: streetAddress,
              addressComplement,
              postalCode,
              city,
              tvaIntracom: computeFrTvaIntracom(siren),
              dirigeantFirstName,
              dirigeantLastName,
              etatAdministratif,
              active: etatAdministratif === 'A',
            };
          });

          return { ok: true as const, results };
        } catch (err: any) {
          const isAbort = err?.name === 'AbortError';
          const code = isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR';
          logger.security('WARN', `PUBLIC_COMPANY_${code}`, `Échec annuaire data.gouv.fr : ${String(err?.message || err)}`, {
            status: 'blocked',
          });
          return {
            ok: false as const,
            status: 502,
            code,
            message: isAbort
              ? 'UPSTREAM_TIMEOUT : Délai dépassé lors de la consultation du service externe.'
              : 'UPSTREAM_ERROR : Service externe temporairement indisponible.',
          };
        }
      })().finally(() => {
        companySearchInFlight.delete(cacheKey);
      });

      pending = createdPending;
      companySearchInFlight.set(cacheKey, createdPending);
    }

    const outcome = await pending;
    if (!outcome.ok) {
      res.status(outcome.status).json({
        success: false,
        code: (outcome as any).code || 'UPSTREAM_ERROR',
        message: outcome.message,
        results: [],
      });
      return;
    }

    const env = cacheManager.set('companies_api', cacheKey, outcome.results, 3600);
    res.setHeader('ETag', env.etag);
    res.setHeader('X-savapp-Cache', 'MISS');
    res.json({ success: true, results: outcome.results });
  });

  const geocodeAddress = async (query: string): Promise<{ lat: number; lon: number; label: string } | null> => {
    const clean = query.trim();
    if (clean.length < 3) return null;

    const cacheKey = `geo:${clean.toLowerCase()}`;
    const cached = cacheManager.get<{ lat: number; lon: number; label: string }>('geo_addr', cacheKey);
    if (cached) return cached.payload;

    // 1. Try official French BAN API (api-adresse.data.gouv.fr)
    try {
      const banResp = await safeFetchOutbound(
        `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(clean)}&limit=1`,
        {
          allowedHosts: ['api-adresse.data.gouv.fr'],
          allowHttp: false,
          timeoutMs: 5000,
          headers: { Accept: 'application/json', 'User-Agent': 'savapp-Atelier/2.7' },
        }
      );
      if (banResp.ok) {
        const banData: any = await banResp.json();
        const feat = Array.isArray(banData?.features) ? banData.features[0] : null;
        const coords = feat?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          const result = {
            lon: Number(coords[0]),
            lat: Number(coords[1]),
            label: String(feat?.properties?.label || clean),
          };
          cacheManager.set('geo_addr', cacheKey, result, 3600);
          return result;
        }
      }
    } catch {
      // Fall through to Nominatim
    }

    // 2. Fallback to OpenStreetMap Nominatim
    try {
      const nomResp = await safeFetchOutbound(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(clean)}`,
        {
          allowedHosts: ['nominatim.openstreetmap.org'],
          allowHttp: false,
          timeoutMs: 5000,
          headers: { Accept: 'application/json', 'User-Agent': 'savapp-Atelier/2.7' },
        }
      );
      if (nomResp.ok) {
        const nomData: any = await nomResp.json();
        const first = Array.isArray(nomData) ? nomData[0] : null;
        if (first?.lat && first?.lon) {
          const result = {
            lat: Number(first.lat),
            lon: Number(first.lon),
            label: String(first.display_name || clean),
          };
          cacheManager.set('geo_addr', cacheKey, result, 3600);
          return result;
        }
      }
    } catch {
      // ignore
    }

    return null;
  };

  const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  app.get('/api/v1/geo/distance', publicLimiter, async (req: Request, res: Response) => {
    const origin = String(req.query.origin || '').trim();
    const destination = String(req.query.destination || '').trim();

    if (origin.length < 3 || destination.length < 3) {
      res.status(400).json({
        success: false,
        message: "L'adresse de la boutique et l'adresse d'intervention sont requises.",
      });
      return;
    }

    const cacheKey = `dist:${origin.toLowerCase()}=>${destination.toLowerCase()}`;
    const cached = cacheManager.get<any>('geo_distance', cacheKey);
    if (cached) {
      res.json({ ...cached.payload, cached: true });
      return;
    }

    try {
      const [originGeo, destGeo] = await Promise.all([geocodeAddress(origin), geocodeAddress(destination)]);
      if (!originGeo) {
        res.status(422).json({
          success: false,
          message: "Impossible de localiser l'adresse de votre boutique. Vérifiez les Paramètres entreprise.",
        });
        return;
      }
      if (!destGeo) {
        res.status(422).json({
          success: false,
          message: "Impossible de localiser l'adresse d'intervention. Vérifiez la rue, le code postal et la ville.",
        });
        return;
      }

      let distanceKm = 0;
      let durationMinutes = 0;
      let source: 'route' | 'estimated' = 'estimated';

      // Try OSRM road route first
      try {
        const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originGeo.lon},${originGeo.lat};${destGeo.lon},${destGeo.lat}?overview=false`;
        const osrmResp = await safeFetchOutbound(osrmUrl, {
          allowedHosts: ['router.project-osrm.org'],
          allowHttp: false,
          timeoutMs: 5000,
          headers: { Accept: 'application/json', 'User-Agent': 'savapp-Atelier/2.7' },
        });
        if (osrmResp.ok) {
          const osrmData: any = await osrmResp.json();
          const route = Array.isArray(osrmData?.routes) ? osrmData.routes[0] : null;
          if (route && typeof route.distance === 'number') {
            distanceKm = Math.round((route.distance / 1000) * 10) / 10;
            durationMinutes = Math.max(1, Math.round((Number(route.duration) || 0) / 60));
            source = 'route';
          }
        }
      } catch {
        // Fallback to Haversine below
      }

      if (source !== 'route') {
        const straightKm = haversineKm(originGeo.lat, originGeo.lon, destGeo.lat, destGeo.lon);
        distanceKm = Math.round(straightKm * 1.25 * 10) / 10;
        durationMinutes = Math.max(1, Math.round((distanceKm / 45) * 60));
      }

      const payload = {
        success: true,
        distanceKm,
        durationMinutes,
        originLabel: originGeo.label,
        destinationLabel: destGeo.label,
        source,
      };
      cacheManager.set('geo_distance', cacheKey, payload, 600);
      res.json(payload);
    } catch (err: any) {
      const isAbort = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('timeout');
      const code = isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR';
      logger.security('WARN', `PUBLIC_GEO_${code}`, `Échec calcul distance : ${String(err?.message || err)}`, {
        ip: extractClientIp(req),
        status: 'blocked',
      });
      res.status(502).json({
        success: false,
        code,
        message: isAbort
          ? 'UPSTREAM_TIMEOUT : Délai dépassé lors du calcul de distance.'
          : 'UPSTREAM_ERROR : Service de calcul de distance temporairement indisponible.',
      });
    }
  });

  app.get('/api/v1/public/track/:code', trackingLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    const ip = extractClientIp(req);
    const rawCode = String(req.params.code || '').trim();
    if (!rawCode || rawCode.length < 4 || rawCode.length > 96) {
      res.status(400).json({ success: false, message: 'Référence de dossier invalide.' });
      return;
    }
    if (!currentDbConfig.connected) {
      res.status(503).json({
        success: false,
        code: 'NO_DB',
        message: 'Base de données non connectée sur le serveur.',
      });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const ticketSql =
        db.engine === 'postgresql'
          ? `SELECT * FROM ${qId(db.engine, `${p}tickets`)} WHERE LOWER("code") = LOWER($1) LIMIT 1`
          : `SELECT * FROM ${qId(db.engine, `${p}tickets`)} WHERE LOWER(\`code\`) = LOWER(?) LIMIT 1`;

      const rows = await db.query(ticketSql, [rawCode]);
      const t = rows[0];
      if (!t) {
        await applyProgressiveTrackMissDelay(ip);
        logger.security('WARN', 'PUBLIC_TRACK_MISS', 'Recherche publique de dossier infructueuse.', { ip, status: 'blocked' });
        res.status(404).json({
          success: false,
          message: 'Dossier introuvable.',
        });
        return;
      }

      const devisData = safeJsonParse<any>(t.devis_json, null);
      if (!isTrackingTokenValid(req, t, devisData)) {
        await applyProgressiveTrackMissDelay(ip);
        logger.security('WARN', 'PUBLIC_TRACK_TOKEN_DENIED', 'Accès au suivi public refusé (jeton de suivi manquant ou invalide).', {
          ip,
          status: 'blocked',
        });
        res.status(403).json({
          success: false,
          code: 'TRACKING_TOKEN_REQUIRED',
          message: 'Jeton de suivi valide requis.',
        });
        return;
      }

      const clientData = decryptTicketClientJson(t.client_json, {});
      const deviceData = safeJsonParse<any>(t.device_json, {});
      const notes = safeJsonParse<any[]>(t.diagnostic_notes_json, []);
      const history = safeJsonParse<any[]>(t.history_json, []);

      let shopData: any = null;
      try {
        const cfgSql =
          db.engine === 'postgresql'
            ? `SELECT "value" FROM ${qId(db.engine, `${p}configuration`)} WHERE "name" = $1 LIMIT 1`
            : `SELECT \`value\` FROM ${qId(db.engine, `${p}configuration`)} WHERE \`name\` = ? LIMIT 1`;
        const cfgRows = await db.query(cfgSql, ['SAV_SHOP_INFO_JSON']);
        shopData = safeJsonParse(cfgRows[0]?.value, null);
      } catch {
        shopData = null;
      }

      const maskName = (val: string) => {
        const s = String(val || '').trim();
        if (!s) return '';
        return s.length <= 1 ? s : `${s.charAt(0).toUpperCase()}${'*'.repeat(Math.min(4, s.length - 1))}`;
      };

      const clientDisplay = clientData.company
        ? maskName(String(clientData.company))
        : [
            clientData.firstName ? maskName(String(clientData.firstName)) : '',
            clientData.lastName ? maskName(String(clientData.lastName)) : '',
          ]
            .filter(Boolean)
            .join(' ');

      const allocatedParts = safeJsonParse<any[]>(t.allocated_parts_json, []).map((part) => ({
        partName: String(part?.partName || 'Pièce'),
        quantity: Number(part?.quantity || 1),
        unitPriceHT: Number(part?.unitPriceHT || 0),
        tvaRate: Number(part?.tvaRate ?? 20),
        totalHT: Number(part?.totalHT || 0),
      }));

      const laborItems = safeJsonParse<any[]>(t.labor_items_json, []).map((labor) => ({
        description: String(labor?.description || 'Main d’œuvre'),
        rateHT: Number(labor?.rateHT || 0),
        tvaRate: Number(labor?.tvaRate ?? 20),
        totalHT: Number(labor?.totalHT || 0),
      }));

      const publicNotes = notes
        .filter((n) => !n?.internalOnly && !String(n?.note || '').startsWith('[NOTE TECHNIQUE INTERNE]'))
        .map((n) => ({
          timestamp: n.timestamp,
          author: 'Atelier',
          note: String(n.note || '').slice(0, 600),
        }));

      const payload = {
        success: true,
        ticket: {
          code: t.code,
          status: t.status,
          urgency: t.urgency || 'standard',
          createdAt: t.created_at || new Date().toISOString(),
          updatedAt: t.updated_at || new Date().toISOString(),
          clientDisplay: clientDisplay || 'Client',
          device: {
            category: deviceData.category || '',
            brand: deviceData.brand || '',
            model: deviceData.model || '',
          },
          reportedProblem: String(t.reported_problem || '').slice(0, 400),
          totalHT: Number(t.total_ht || 0),
          totalTVA: Number(t.total_tva || 0),
          totalTTC: Number(t.total_ttc || 0),
          depositPaid: Number(t.deposit_paid || 0),
          balanceDue: Number(t.balance_due || 0),
          allocatedParts,
          laborItems,
          devisStatus: devisData?.status || null,
          devis: sanitizePublicDevis(devisData, t.code, t.created_at),
          publicNotes,
          history: history.map((h) => ({
            timestamp: h.timestamp,
            action: h.action,
          })),
        },
        shop: shopData
          ? {
              name: shopData.name || 'Atelier SAV',
              phone: shopData.phone || '',
              postalCode: shopData.postalCode || '',
              city: shopData.city || '',
              logoUrl: shopData.logoUrl || '',
              openingHours: shopData.openingHours || '',
            }
          : null,
      };

      res.json(payload);
    } catch (err: any) {
      logger.sql('ERROR', 'PUBLIC_TRACK_ERROR', formatDbDiagnostic(err, currentDbConfig));
      res.status(500).json({
        success: false,
        message: 'Service de suivi momentanément indisponible.',
      });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.post('/api/v1/public/track/:code/sign-devis', signDevisLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    const ip = extractClientIp(req);
    const rawCode = String(req.params.code || '').trim();
    const signatureSvg = typeof req.body?.signatureSvg === 'string' ? req.body.signatureSvg.trim() : '';

    if (!rawCode || rawCode.length < 4 || rawCode.length > 96) {
      res.status(400).json({ success: false, message: 'Référence de dossier invalide.' });
      return;
    }

    if (
      !signatureSvg ||
      signatureSvg.length < 30 ||
      signatureSvg.length > 300000 ||
      (!signatureSvg.startsWith('data:image/png;base64,') && !signatureSvg.startsWith('data:image/svg+xml'))
    ) {
      res.status(400).json({ success: false, message: 'Signature invalide ou manquante.' });
      return;
    }

    const svgSecurity = sanitizeInlineSvgDataUrl(signatureSvg);
    if (!svgSecurity.safe) {
      logger.security('SECURITY', 'SVG_XSS_BLOCKED', 'Signature SVG suspecte bloquée.', {
        ip,
        status: 'blocked',
      });
      res.status(400).json({ success: false, message: svgSecurity.reason || 'Contenu de signature non autorisé.' });
      return;
    }

    if (!currentDbConfig.connected) {
      res.status(503).json({
        success: false,
        code: 'NO_DB',
        message: 'Base de données non connectée sur le serveur.',
      });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const selectSql =
        db.engine === 'postgresql'
          ? `SELECT * FROM ${qId(db.engine, `${p}tickets`)} WHERE LOWER("code") = LOWER($1) LIMIT 1`
          : `SELECT * FROM ${qId(db.engine, `${p}tickets`)} WHERE LOWER(\`code\`) = LOWER(?) LIMIT 1`;

      const rows = await db.query(selectSql, [rawCode]);
      const t = rows[0];
      if (!t) {
        await applyProgressiveTrackMissDelay(ip);
        logger.security('WARN', 'PUBLIC_SIGN_MISS', 'Tentative de signature devis sur dossier inexistant.', { ip, status: 'blocked' });
        res.status(404).json({ success: false, message: 'Dossier introuvable.' });
        return;
      }

      if (t.status === 'closed') {
        res.status(400).json({ success: false, message: 'Ce dossier est clôturé et ne peut plus être signé.' });
        return;
      }

      const currentDevis = safeJsonParse<any>(t.devis_json, null);
      if (!isTrackingTokenValid(req, t, currentDevis)) {
        await applyProgressiveTrackMissDelay(ip);
        logger.security('WARN', 'PUBLIC_SIGN_TOKEN_DENIED', 'Signature devis publique refusée (jeton de suivi manquant ou invalide).', {
          ip,
          status: 'blocked',
        });
        res.status(403).json({
          success: false,
          code: 'TRACKING_TOKEN_REQUIRED',
          message: 'Jeton de suivi valide requis.',
        });
        return;
      }

      if (currentDevis?.status === 'approved') {
        res.status(400).json({ success: false, message: 'Ce devis est déjà signé et approuvé.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const devisNumber = currentDevis?.devisNumber || `DEV-${String(t.code).replace('SAV-', '')}`;
      const updatedDevis = {
        id: currentDevis?.id || `dev_${Date.now()}`,
        devisNumber,
        issuedAt: currentDevis?.issuedAt || nowIso,
        validUntil: currentDevis?.validUntil || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
        ...currentDevis,
        clientSignatureSvg: signatureSvg,
        signedAt: nowIso,
        status: 'approved',
      };

      const history = safeJsonParse<any[]>(t.history_json, []);
      history.push({
        timestamp: nowIso,
        action: 'Devis approuvé et signé',
        author: 'Client (QR Code Mobile)',
        details: `Signature électronique enregistrée en ligne pour le devis ${devisNumber}`,
      });

      const nextStatus = t.status === 'received' ? 'diagnosing' : t.status;

      const updateSql =
        db.engine === 'postgresql'
          ? `UPDATE ${qId(db.engine, `${p}tickets`)} SET "status" = $1, "devis_json" = $2, "history_json" = $3, "updated_at" = $4 WHERE "id_ticket" = $5`
          : `UPDATE ${qId(db.engine, `${p}tickets`)} SET \`status\` = ?, \`devis_json\` = ?, \`history_json\` = ?, \`updated_at\` = ? WHERE \`id_ticket\` = ?`;

      await db.query(updateSql, [
        nextStatus,
        JSON.stringify(updatedDevis),
        JSON.stringify(history),
        nowIso,
        t.id_ticket,
      ]);

      cacheManager.invalidateNamespace('tracking');
      cacheManager.invalidateNamespace('sql_lists');

      res.json({
        success: true,
        status: nextStatus,
        devis: sanitizePublicDevis(updatedDevis, t.code, t.created_at),
      });
    } catch (err: any) {
      logger.sql('ERROR', 'PUBLIC_SIGN_DEVIS_ERROR', formatDbDiagnostic(err, currentDbConfig));
      res.status(500).json({
        success: false,
        message: 'Impossible d’enregistrer la signature pour le moment.',
      });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  // Staff-only tracking token generation / rotation (stores SHA-256 hash only; returns plaintext token once)
  app.post(
    '/api/v1/tickets/:code/tracking-token',
    requireCsrfToken,
    requireDbAuthIfUsersExist,
    requireRole(['admin', 'technician', 'receptionist']),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const rawCode = String(req.params.code || '').trim();
      if (!rawCode || rawCode.length < 4 || rawCode.length > 96) {
        res.status(400).json({ success: false, message: 'Référence de dossier invalide.' });
        return;
      }
      if (!currentDbConfig.connected) {
        res.status(503).json({ success: false, code: 'NO_DB', message: 'Base de données non connectée.' });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        const selectSql =
          db.engine === 'postgresql'
            ? `SELECT "id_ticket", "code" FROM ${qId(db.engine, `${p}tickets`)} WHERE LOWER("code") = LOWER($1) LIMIT 1`
            : `SELECT \`id_ticket\`, \`code\` FROM ${qId(db.engine, `${p}tickets`)} WHERE LOWER(\`code\`) = LOWER(?) LIMIT 1`;
        const rows = await db.query(selectSql, [rawCode]);
        const t = rows[0];
        if (!t) {
          res.status(404).json({ success: false, message: 'Dossier introuvable.' });
          return;
        }

        const rawToken = generateTrackingToken();
        const tokenHash = hashTrackingToken(rawToken);
        const createdAt = new Date().toISOString();
        const updateSql =
          db.engine === 'postgresql'
            ? `UPDATE ${qId(db.engine, `${p}tickets`)} SET "tracking_token_hash" = $1, "tracking_token_created_at" = $2 WHERE "id_ticket" = $3`
            : `UPDATE ${qId(db.engine, `${p}tickets`)} SET \`tracking_token_hash\` = ?, \`tracking_token_created_at\` = ? WHERE \`id_ticket\` = ?`;
        await db.query(updateSql, [tokenHash, createdAt, t.id_ticket]);

        logger.security('SECURITY', 'TRACKING_TOKEN_ISSUED', `Jeton de suivi public (256 bits, hashé) généré/renouvelé pour ${t.code}.`, {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        });

        res.json({
          success: true,
          code: t.code,
          trackingToken: rawToken,
          createdAt,
          trackingPath: `/?track=${encodeURIComponent(t.code)}#t=${encodeURIComponent(rawToken)}`,
        });
      } catch (err: any) {
        logger.sql('ERROR', 'TRACKING_TOKEN_ISSUE_ERROR', formatDbDiagnostic(err, currentDbConfig));
        res.status(500).json({ success: false, message: 'Impossible de générer le jeton de suivi.' });
      } finally {
        if (db) {
          try {
            await db.end();
          } catch {
            // ignore
          }
        }
      }
    }
  );

  // Staff-only tracking token revocation
  app.delete(
    '/api/v1/tickets/:code/tracking-token',
    requireCsrfToken,
    requireDbAuthIfUsersExist,
    requireRole(['admin', 'technician', 'receptionist']),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const rawCode = String(req.params.code || '').trim();
      if (!rawCode || rawCode.length < 4 || rawCode.length > 96) {
        res.status(400).json({ success: false, message: 'Référence de dossier invalide.' });
        return;
      }
      if (!currentDbConfig.connected) {
        res.status(503).json({ success: false, code: 'NO_DB', message: 'Base de données non connectée.' });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        const updateSql =
          db.engine === 'postgresql'
            ? `UPDATE ${qId(db.engine, `${p}tickets`)} SET "tracking_token_hash" = NULL, "tracking_token_created_at" = NULL WHERE LOWER("code") = LOWER($1)`
            : `UPDATE ${qId(db.engine, `${p}tickets`)} SET \`tracking_token_hash\` = NULL, \`tracking_token_created_at\` = NULL WHERE LOWER(\`code\`) = LOWER(?)`;
        await db.query(updateSql, [rawCode]);

        logger.security('WARN', 'TRACKING_TOKEN_REVOKED', `Jeton de suivi public révoqué pour ${rawCode}.`, {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        });

        res.json({ success: true, message: 'Jeton de suivi révoqué.' });
      } catch (err: any) {
        logger.sql('ERROR', 'TRACKING_TOKEN_REVOKE_ERROR', formatDbDiagnostic(err, currentDbConfig));
        res.status(500).json({ success: false, message: 'Impossible de révoquer le jeton de suivi.' });
      } finally {
        if (db) {
          try {
            await db.end();
          } catch {
            // ignore
          }
        }
      }
    }
  );

  // Payment & external webhooks protected by HMAC-SHA512 + 5-min anti-replay (timestamp + nonce)
  app.post('/api/v1/webhooks/payment', publicLimiter, (req: Request, res: Response) => {
    const rawBody =
      typeof (req as any).rawBody === 'string'
        ? (req as any).rawBody
        : JSON.stringify(req.body ?? {});

    const verification = verifyWebhookHmacSha512AntiReplay({
      rawBody,
      signatureHeader: String(req.headers['x-savapp-signature'] || ''),
      timestampHeader: String(req.headers['x-savapp-timestamp'] || ''),
      nonceHeader: String(req.headers['x-savapp-nonce'] || ''),
    });

    const ip = extractClientIp(req);

    if (!verification.valid) {
      const isReplay =
        verification.code === 'REPLAY_ATTACK_DETECTED' ||
        verification.code === 'REPLAY_TIMESTAMP_EXPIRED';
      logger.security(
        'SECURITY',
        isReplay ? 'WEBHOOK_REPLAY_BLOCKED' : 'WEBHOOK_SIGNATURE_INVALID',
        `${verification.code} (${req.path}): ${verification.message}`,
        { ip, status: 'blocked' }
      );
      res.status(verification.code === 'REPLAY_ATTACK_DETECTED' ? 409 : 401).json({
        success: false,
        code: verification.code,
        message: verification.message,
      });
      return;
    }

    const eventType = String(req.body?.event || req.body?.type || 'payment.event');
    const reference = String(req.body?.reference || req.body?.invoiceNumber || '');
    logger.security(
      'SECURITY',
      'WEBHOOK_PAYMENT_VERIFIED',
      `Webhook HMAC-SHA512 authentifié (${eventType}${reference ? ` · ${reference}` : ''})`,
      { ip, status: 'ok' }
    );

    res.json({
      success: true,
      verified: true,
      algorithm: 'HMAC-SHA512',
      antiReplay: 'timestamp<=300s+nonce',
      timestamp: verification.timestamp,
      nonce: verification.nonce,
      event: eventType,
    });
  });
}
