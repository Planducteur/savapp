/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DatabaseConfig,
  DeviceCategoryNode,
  ShopInfo,
  ShopPaymentMethod,
} from '../types';

export const DEFAULT_PAYMENT_METHODS: ShopPaymentMethod[] = [
  { id: 'pm_card', label: 'Carte bancaire', family: 'card', enabled: true, isDefault: true, badge: 'Carte' },
  { id: 'pm_cash', label: 'Espèces', family: 'cash', enabled: true, isDefault: false, badge: 'Espèces' },
  { id: 'pm_cheque', label: 'Chèque', family: 'cheque', enabled: true, isDefault: false, badge: 'Chèque' },
  { id: 'pm_transfer', label: 'Virement', family: 'transfer', enabled: true, isDefault: false, badge: 'Virement' },
  { id: 'pm_alma', label: 'Alma 3x', family: 'finance', enabled: true, isDefault: false, badge: 'Financé' },
];

export const DEFAULT_DEVICE_TAXONOMY: DeviceCategoryNode[] = [
  {
    name: 'Console',
    brands: [
      {
        name: 'Sony',
        models: [
          'PlayStation 5 Disc Edition (CFI-1116A)',
          'PlayStation 5 Digital Edition (CFI-1116B)',
          'PlayStation 5 Slim (CFI-2000)',
          'PlayStation 5 Pro',
          'PlayStation 4 Pro (CUH-7200)',
          'PlayStation 4 Slim (CUH-2200)',
          'PlayStation Portal',
          'Manette DualSense',
        ],
      },
      {
        name: 'Microsoft',
        models: ['Xbox Series X 1To', 'Xbox Series S 512Go', 'Xbox One X', 'Xbox One S'],
      },
      {
        name: 'Nintendo',
        models: ['Switch OLED (HEG-001)', 'Switch Standard V2 (HAC-001-01)', 'Switch Lite (HDH-001)', 'Joy-Con'],
      },
      {
        name: 'Valve',
        models: ['Steam Deck OLED', 'Steam Deck LCD'],
      },
      {
        name: 'Asus',
        models: ['ROG Ally RC71L', 'ROG Ally X'],
      },
      {
        name: 'Lenovo',
        models: ['Legion Go'],
      },
    ],
  },
  {
    name: 'Smartphone',
    brands: [
      {
        name: 'Apple',
        models: [
          'iPhone 16 Pro Max',
          'iPhone 16 Pro',
          'iPhone 16',
          'iPhone 15 Pro Max',
          'iPhone 15 Pro',
          'iPhone 15',
          'iPhone 14 Pro',
          'iPhone 14',
          'iPhone 13',
          'iPhone 12',
          'iPhone SE',
        ],
      },
      {
        name: 'Samsung',
        models: [
          'Galaxy S24 Ultra',
          'Galaxy S24+',
          'Galaxy S24',
          'Galaxy S23 Ultra',
          'Galaxy S23',
          'Galaxy A55 5G',
          'Galaxy A54 5G',
          'Galaxy Z Fold 5',
          'Galaxy Z Flip 5',
        ],
      },
      {
        name: 'Google',
        models: ['Pixel 9 Pro', 'Pixel 9', 'Pixel 8 Pro', 'Pixel 8', 'Pixel 7a'],
      },
      {
        name: 'Xiaomi',
        models: ['Xiaomi 14', 'Xiaomi 13 Pro', 'Redmi Note 13 Pro', 'Redmi Note 12 Pro'],
      },
      {
        name: 'Huawei',
        models: ['P60 Pro', 'Mate 50 Pro', 'P40 Pro'],
      },
      {
        name: 'Sony',
        models: ['Xperia 1 V', 'Xperia 5 V'],
      },
      {
        name: 'Honor',
        models: ['Magic 6 Pro', 'Honor 90'],
      },
      {
        name: 'Oppo',
        models: ['Find X5 Pro', 'Reno 10'],
      },
    ],
  },
  {
    name: 'PC Portable',
    brands: [
      {
        name: 'Apple',
        models: ['MacBook Pro 16 M3', 'MacBook Pro 14 M3', 'MacBook Air 15 M3', 'MacBook Air 13 M2'],
      },
      {
        name: 'Asus',
        models: ['ROG Zephyrus G14', 'ZenBook 14 OLED', 'VivoBook 15', 'TUF Gaming A15'],
      },
      {
        name: 'Lenovo',
        models: ['ThinkPad X1 Carbon Gen 11', 'IdeaPad Gaming 3', 'Legion 5 Pro', 'Yoga Slim 7'],
      },
      {
        name: 'Dell',
        models: ['XPS 15 (9530)', 'XPS 13', 'Latitude 5540', 'Inspiron 16'],
      },
      {
        name: 'HP',
        models: ['Spectre x360', 'Envy 17', 'Omen 16 Gaming', 'Pavilion 15'],
      },
      {
        name: 'Microsoft',
        models: ['Surface Pro 9', 'Surface Laptop 5'],
      },
      {
        name: 'Acer',
        models: ['Nitro 5', 'Swift Go 14'],
      },
      {
        name: 'MSI',
        models: ['Katana 15', 'Stealth 14'],
      },
    ],
  },
  {
    name: 'PC Fixe / Mac',
    brands: [
      {
        name: 'Apple',
        models: ['iMac 24 M3', 'Mac Mini M2', 'Mac Studio'],
      },
      {
        name: 'HP',
        models: ['Pavilion Desktop', 'Omen 45L'],
      },
      {
        name: 'Dell',
        models: ['OptiPlex 7010', 'XPS Desktop'],
      },
      {
        name: 'Lenovo',
        models: ['ThinkCentre M70q', 'Legion Tower 5'],
      },
      {
        name: 'PC Assemblé / Sur mesure',
        models: ['Tour Gaming Custom', 'Station Bureautique'],
      },
    ],
  },
  {
    name: 'Tablette',
    brands: [
      {
        name: 'Apple',
        models: ['iPad Pro 13 M4', 'iPad Pro 11 M2', 'iPad Air 5', 'iPad 10e gén', 'iPad Mini 6'],
      },
      {
        name: 'Samsung',
        models: ['Galaxy Tab S9 Ultra', 'Galaxy Tab S9', 'Galaxy Tab A9+'],
      },
      {
        name: 'Xiaomi',
        models: ['Xiaomi Pad 6', 'Redmi Pad SE'],
      },
      {
        name: 'Lenovo',
        models: ['Tab P12', 'Tab M11'],
      },
      {
        name: 'Microsoft',
        models: ['Surface Go 3'],
      },
    ],
  },
  {
    name: 'Audio / Hi-Fi',
    brands: [
      {
        name: 'Apple',
        models: ['AirPods Pro 2', 'AirPods Max', 'AirPods 3'],
      },
      {
        name: 'Sony',
        models: ['WH-1000XM5', 'WF-1000XM5', 'LinkBuds S'],
      },
      {
        name: 'JBL',
        models: ['Charge 5', 'Flip 6', 'Tune 770NC'],
      },
      {
        name: 'Bose',
        models: ['QuietComfort Ultra', 'SoundLink Flex'],
      },
      {
        name: 'Marshall',
        models: ['Major IV', 'Stanmore III'],
      },
    ],
  },
  {
    name: 'Trottinette / Mobilité',
    brands: [
      {
        name: 'Xiaomi',
        models: ['Electric Scooter 4 Pro', 'Mi Electric Scooter 3', 'Electric Scooter 4 Ultra'],
      },
      {
        name: 'Segway-Ninebot',
        models: ['Max G2 E', 'F2 Pro E', 'E2 Plus'],
      },
      {
        name: 'Dualtron',
        models: ['Dualtron Mini', 'Dualtron Victor Luxury'],
      },
      {
        name: 'DJI',
        models: ['Mini 4 Pro', 'Air 3', 'Mavic 3 Pro'],
      },
    ],
  },
];

export const computeFrTvaIntracom = (sirenOrSiret?: string): string => {
  const digits = String(sirenOrSiret || '').replace(/\D/g, '');
  if (digits.length < 9) return '';
  const siren = digits.slice(0, 9);
  const num = Number(siren);
  if (!Number.isFinite(num) || num <= 0) return '';
  const key = (12 + 3 * (num % 97)) % 97;
  return `FR${String(key).padStart(2, '0')}${siren}`;
};

export const DEFAULT_SHOP_INFO: ShopInfo = {
  name: 'Mon Atelier SAV',
  legalForm: '',
  email: '',
  phone: '',
  address: '',
  postalCode: '',
  city: '',
  siret: '',
  tvaIntracom: '',
  rcsCity: '',
  defaultTvaRate: 20,
  intakeFeeDefault: 20,
  website: '',
  openingHours: '',
  logoUrl: '',
  paymentMethods: DEFAULT_PAYMENT_METHODS,
  travelBaseZoneKm: 10,
  travelBaseFeeTTC: 50,
  travelExtraFeeTTC: 1,
  travelExtraStepKm: 1,
};

export const DEFAULT_DB_CONFIG: DatabaseConfig = {
  engine: 'postgresql',
  host: '',
  port: 5432,
  database: 'postgres',
  username: 'postgres',
  password: '',
  connectionString: '',
  prefix: 'sav_',
  isConnected: false,
  seedDemoData: false,
  syncStatus: 'offline',
};
