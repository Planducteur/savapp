# Graph Report - sav.app  (2026-11-06)

## Corpus Check
- 166 files · ~156,746 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 4, .prisma 1, .tsbuildinfo 1)

## Summary
- 3171 nodes · 4729 edges · 145 communities (81 shown, 64 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 124 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Module 0
- Module 1
- Module 2
- Module 3
- Module 4
- Module 5
- Module 6
- Module 7
- Module 8
- Module 9
- Module 10
- Module 11
- Module 12
- Module 13
- Module 14
- Module 15
- Module 16
- Module 17
- Module 18
- Module 19
- Module 20
- Module 21
- Module 22
- Module 23
- Module 24
- Module 25
- Module 26
- Module 27
- Module 28
- Module 29
- Module 30
- Module 31
- Module 32
- Module 33
- Module 34
- Module 35
- Module 36
- Module 37
- Module 38
- Module 39
- Module 40
- Module 41
- Module 42
- Module 43
- Module 44
- Module 45
- Module 46
- Module 47
- Module 48
- Module 49
- Module 50
- Module 51
- Module 52
- Module 53
- Module 54
- Module 55
- Module 56
- Module 57
- Module 58
- Module 59
- Module 60
- Module 61
- Module 62
- Module 63
- Module 64
- Module 65
- Module 66
- Module 67
- Module 68
- Module 69
- Module 70
- Module 71
- Module 72
- Module 73
- Module 74
- Module 75
- Module 76
- Module 77
- Module 78
- Module 79
- Module 80
- Module 81
- Module 82
- Module 83
- Module 84
- Module 85
- Module 86
- Module 87
- Module 88
- Module 89
- Module 90
- Module 91
- Module 92
- Module 93
- Module 94
- Module 95
- Module 96
- Module 97
- Module 98
- Module 99
- Module 100
- Module 101
- Module 102
- Module 103
- Module 104
- Module 105
- Module 106
- Module 107
- Module 108
- Module 109
- Module 110
- Module 111
- Module 112
- Module 113
- Module 114
- Module 115
- Module 116
- Module 117
- Module 118
- Module 119
- Module 120
- Module 121
- Module 122
- Module 123
- Module 124
- Module 125
- Module 126

## God Nodes (most connected - your core abstractions)
1. `api()` - 64 edges
2. `AuthUser` - 58 edges
3. `CurrentUser` - 53 edges
4. `PrismaService` - 40 edges
5. `react` - 34 edges
6. `PrismaClient` - 30 edges
7. `ROLES` - 30 edges
8. `Body()` - 29 edges
9. `@prisma/client` - 27 edges
10. `AuditService` - 27 edges

## Surprising Connections (you probably didn't know these)
- `AccountingController` --references--> `ROLES`  [EXTRACTED]
  apps/api/src/accounting/accounting.controller.ts → packages/sdk/src/index.ts
- `UsersController` --references--> `ROLES`  [EXTRACTED]
  apps/api/src/users/users.controller.ts → packages/sdk/src/index.ts
- `issue()` --indirect_call--> `vat()`  [INFERRED]
  apps/web/src/pages/tickets/InvoiceModal.tsx → apps/api/src/accounting/fec.service.ts
- `AuditController` --references--> `ROLES`  [EXTRACTED]
  apps/api/src/audit/audit.controller.ts → packages/sdk/src/index.ts
- `PrismaDbService` --inherits--> `DbService`  [EXTRACTED]
  apps/api/src/modules/db.service.ts → packages/sdk/src/index.ts

## Import Cycles
- None detected.

## Communities (145 total, 64 thin omitted)

### Community 0 - "Module 0"
Cohesion: 0.01
Nodes (148): AnyNull, Args, At, AtLeast, AtLoose, AtStrict, AuditLogOrderByRelevanceFieldEnum, AuditLogScalarFieldEnum (+140 more)

### Community 1 - "Module 1"
Cohesion: 0.02
Nodes (93): AggregateTicket, GetTicketAggregateType, GetTicketGroupByPayload, Ticket$eventsArgs, Ticket$laborArgs, Ticket$partsArgs, TicketAggregateArgs, TicketAvgAggregateInputType (+85 more)

### Community 2 - "Module 2"
Cohesion: 0.05
Nodes (34): AppModule, PrismaClient, canWrite(), donePage(), InstallController, installPage(), prismaCli(), sameOriginJson() (+26 more)

### Community 3 - "Module 3"
Cohesion: 0.03
Nodes (76): AggregateUser, DateTimeFieldUpdateOperationsInput, EnumRoleFieldUpdateOperationsInput, GetUserAggregateType, GetUserGroupByPayload, IntFieldUpdateOperationsInput, NullableDateTimeFieldUpdateOperationsInput, StringFieldUpdateOperationsInput (+68 more)

### Community 4 - "Module 4"
Cohesion: 0.03
Nodes (75): AggregateSession, GetSessionAggregateType, GetSessionGroupByPayload, NullableStringFieldUpdateOperationsInput, SessionAggregateArgs, SessionAvgAggregateInputType, SessionAvgAggregateOutputType, SessionAvgOrderByAggregateInput (+67 more)

### Community 5 - "Module 5"
Cohesion: 0.03
Nodes (74): AggregateSaleLine, GetSaleLineAggregateType, GetSaleLineGroupByPayload, SaleLineAggregateArgs, SaleLineAvgAggregateInputType, SaleLineAvgAggregateOutputType, SaleLineAvgOrderByAggregateInput, SaleLineCountAggregateInputType (+66 more)

### Community 6 - "Module 6"
Cohesion: 0.03
Nodes (74): AggregateTicketEvent, GetTicketEventAggregateType, GetTicketEventGroupByPayload, TicketEventAggregateArgs, TicketEventAvgAggregateInputType, TicketEventAvgAggregateOutputType, TicketEventAvgOrderByAggregateInput, TicketEventCountAggregateInputType (+66 more)

### Community 7 - "Module 7"
Cohesion: 0.03
Nodes (74): AggregateTicketLabor, GetTicketLaborAggregateType, GetTicketLaborGroupByPayload, TicketLaborAggregateArgs, TicketLaborAvgAggregateInputType, TicketLaborAvgAggregateOutputType, TicketLaborAvgOrderByAggregateInput, TicketLaborCountAggregateInputType (+66 more)

### Community 8 - "Module 8"
Cohesion: 0.03
Nodes (74): AggregateTicketPart, GetTicketPartAggregateType, GetTicketPartGroupByPayload, TicketPartAggregateArgs, TicketPartAvgAggregateInputType, TicketPartAvgAggregateOutputType, TicketPartAvgOrderByAggregateInput, TicketPartCountAggregateInputType (+66 more)

### Community 9 - "Module 9"
Cohesion: 0.03
Nodes (72): AggregateSale, GetSaleAggregateType, GetSaleGroupByPayload, NullableDecimalFieldUpdateOperationsInput, Sale$linesArgs, SaleAggregateArgs, SaleAvgAggregateInputType, SaleAvgAggregateOutputType (+64 more)

### Community 10 - "Module 10"
Cohesion: 0.04
Nodes (56): AggregateAuditLog, AuditLogAggregateArgs, AuditLogAvgAggregateInputType, AuditLogAvgAggregateOutputType, AuditLogAvgOrderByAggregateInput, AuditLogCountAggregateInputType, AuditLogCountAggregateOutputType, AuditLogCountArgs (+48 more)

### Community 11 - "Module 11"
Cohesion: 0.04
Nodes (56): AggregateCatalogItem, CatalogItemAggregateArgs, CatalogItemAvgAggregateInputType, CatalogItemAvgAggregateOutputType, CatalogItemAvgOrderByAggregateInput, CatalogItemCountAggregateInputType, CatalogItemCountAggregateOutputType, CatalogItemCountArgs (+48 more)

### Community 12 - "Module 12"
Cohesion: 0.04
Nodes (56): AggregateInventoryItem, DecimalFieldUpdateOperationsInput, GetInventoryItemAggregateType, GetInventoryItemGroupByPayload, InventoryItemAggregateArgs, InventoryItemAvgAggregateInputType, InventoryItemAvgAggregateOutputType, InventoryItemAvgOrderByAggregateInput (+48 more)

### Community 13 - "Module 13"
Cohesion: 0.09
Nodes (16): AuditController, AuditService, COOKIE, getCookie(), UNSAFE, STOCK_TYPES, TVA_RATES, verifyPassword() (+8 more)

### Community 14 - "Module 14"
Cohesion: 0.04
Nodes (55): AggregateCreditNote, CreditNoteAggregateArgs, CreditNoteAvgAggregateInputType, CreditNoteAvgAggregateOutputType, CreditNoteAvgOrderByAggregateInput, CreditNoteCountAggregateInputType, CreditNoteCountAggregateOutputType, CreditNoteCountArgs (+47 more)

### Community 15 - "Module 15"
Cohesion: 0.04
Nodes (55): AggregateCustomer, CustomerAggregateArgs, CustomerAvgAggregateInputType, CustomerAvgAggregateOutputType, CustomerAvgOrderByAggregateInput, CustomerCountAggregateInputType, CustomerCountAggregateOutputType, CustomerCountArgs (+47 more)

### Community 16 - "Module 16"
Cohesion: 0.04
Nodes (55): AggregateExpense, ExpenseAggregateArgs, ExpenseAvgAggregateInputType, ExpenseAvgAggregateOutputType, ExpenseAvgOrderByAggregateInput, ExpenseCountAggregateInputType, ExpenseCountAggregateOutputType, ExpenseCountArgs (+47 more)

### Community 17 - "Module 17"
Cohesion: 0.04
Nodes (55): AggregateInvoice, GetInvoiceAggregateType, GetInvoiceGroupByPayload, InvoiceAggregateArgs, InvoiceAvgAggregateInputType, InvoiceAvgAggregateOutputType, InvoiceAvgOrderByAggregateInput, InvoiceCountAggregateInputType (+47 more)

### Community 18 - "Module 18"
Cohesion: 0.04
Nodes (55): AggregateQuote, GetQuoteAggregateType, GetQuoteGroupByPayload, QuoteAggregateArgs, QuoteAvgAggregateInputType, QuoteAvgAggregateOutputType, QuoteAvgOrderByAggregateInput, QuoteCountAggregateInputType (+47 more)

### Community 19 - "Module 19"
Cohesion: 0.04
Nodes (55): AggregateStockMovement, GetStockMovementAggregateType, GetStockMovementGroupByPayload, StockMovementAggregateArgs, StockMovementAvgAggregateInputType, StockMovementAvgAggregateOutputType, StockMovementAvgOrderByAggregateInput, StockMovementCountAggregateInputType (+47 more)

### Community 20 - "Module 20"
Cohesion: 0.04
Nodes (55): AggregateZClosure, GetZClosureAggregateType, GetZClosureGroupByPayload, ZClosureAggregateArgs, ZClosureAvgAggregateInputType, ZClosureAvgAggregateOutputType, ZClosureAvgOrderByAggregateInput, ZClosureCountAggregateInputType (+47 more)

### Community 21 - "Module 21"
Cohesion: 0.08
Nodes (28): creditHash(), CreditNotesService, f2(), METHODS, sha(), ZERO, luhn(), lines() (+20 more)

### Community 22 - "Module 22"
Cohesion: 0.04
Nodes (50): AggregateModuleRecord, BoolFieldUpdateOperationsInput, GetModuleRecordAggregateType, GetModuleRecordGroupByPayload, ModuleRecordAggregateArgs, ModuleRecordCountAggregateInputType, ModuleRecordCountAggregateOutputType, ModuleRecordCountArgs (+42 more)

### Community 23 - "Module 23"
Cohesion: 0.04
Nodes (49): AnyNull, AuditLogOrderByRelevanceFieldEnum, AuditLogScalarFieldEnum, CatalogItemOrderByRelevanceFieldEnum, CatalogItemScalarFieldEnum, CreditNoteOrderByRelevanceFieldEnum, CreditNoteScalarFieldEnum, CustomerOrderByRelevanceFieldEnum (+41 more)

### Community 24 - "Module 24"
Cohesion: 0.04
Nodes (49): AggregateSetting, GetSettingAggregateType, GetSettingGroupByPayload, SettingAggregateArgs, SettingCountAggregateInputType, SettingCountAggregateOutputType, SettingCountArgs, SettingCountOrderByAggregateInput (+41 more)

### Community 25 - "Module 25"
Cohesion: 0.04
Nodes (44): BoolFilter, BoolWithAggregatesFilter, DateTimeFilter, DateTimeNullableFilter, DateTimeNullableWithAggregatesFilter, DateTimeWithAggregatesFilter, DecimalFilter, DecimalNullableFilter (+36 more)

### Community 26 - "Module 26"
Cohesion: 0.10
Nodes (19): AccountingService, agg(), cell(), fr(), pad(), periodOf(), r2(), RATES (+11 more)

### Community 27 - "Module 27"
Cohesion: 0.11
Nodes (24): dependencies, lucide-react@^1.62.0, react@^19.3.1, react-dom@^19.3.1, react-router-dom@^7.18.5, Row, CreditNote, CreditNoteModal() (+16 more)

### Community 28 - "Module 28"
Cohesion: 0.14
Nodes (4): ClientsController, clean(), ClientsService, toPublic()

### Community 29 - "Module 29"
Cohesion: 0.10
Nodes (28): api(), logout(), ClientFormModal(), ClientsPage(), anonymize(), create(), exportRgpd(), save() (+20 more)

### Community 30 - "Module 30"
Cohesion: 0.14
Nodes (23): CreditPanel(), Row, Invoice, InvoiceModal(), issue(), Method, Content, Line (+15 more)

### Community 31 - "Module 31"
Cohesion: 0.18
Nodes (4): AccountingController, TicketInvoiceController, trace(), who()

### Community 32 - "Module 32"
Cohesion: 0.09
Nodes (11): AccountingModule, AuditModule, AuthModule, ClientsModule, InstallModule, InventoryModule, ModulesModule, PrismaModule (+3 more)

### Community 33 - "Module 33"
Cohesion: 0.09
Nodes (28): devDependencies, oxlint@^1.89.0, tailwindcss@^4.3.3, @tailwindcss/vite@^4.3.3, @types/node@^24.19.2, @types/react@^19.3.0, @types/react-dom@^19.3.0, typescript@~7.0.2 (+20 more)

### Community 35 - "Module 35"
Cohesion: 0.13
Nodes (6): InventoryController, clean(), InventoryService, round2(), toPublic(), Body()

### Community 36 - "Module 36"
Cohesion: 0.12
Nodes (12): PosModule, f2(), METHODS, PosActor, PosService, publicSale(), publicZ(), r2() (+4 more)

### Community 37 - "Module 37"
Cohesion: 0.13
Nodes (10): Actor, intIn(), numIn(), r2(), STATUS_LABELS, STATUSES, TicketsService, totals() (+2 more)

### Community 38 - "Module 38"
Cohesion: 0.10
Nodes (5): FecService, vat(), PrismaService, SettingsController, SettingsService

### Community 39 - "Module 39"
Cohesion: 0.11
Nodes (5): AuthController, res_noStore(), AuthGuard, AuthService, sha256()

### Community 40 - "Module 40"
Cohesion: 0.08
Nodes (21): AuditLog, CatalogItem, CreditNote, Customer, $Enums, Expense, InventoryItem, Invoice (+13 more)

### Community 41 - "Module 41"
Cohesion: 0.13
Nodes (6): CatalogController, CatalogModule, CatalogService, DEFAULTS, Kind, KINDS

### Community 42 - "Module 42"
Cohesion: 0.09
Nodes (21): AuditLog, CatalogItem, CreditNote, Customer, $Enums, Expense, InventoryItem, Invoice (+13 more)

### Community 43 - "Module 43"
Cohesion: 0.33
Nodes (3): TicketsController, AuthUser, CurrentUser

### Community 44 - "Module 44"
Cohesion: 0.16
Nodes (14): App(), Header(), ROLE_LABEL, ModulesPage(), SettingsPage(), files, ModuleRoute, Register (+6 more)

### Community 45 - "Module 45"
Cohesion: 0.10
Nodes (21): devDependencies, @nestjs/cli@^12.0.0, @nestjs/testing@^12.0.1, prettier@^3.4.2, source-map-support@^0.5.21, supertest@^7.0.0, ts-node@^10.9.2, @types/jest@^30.0.0 (+13 more)

### Community 46 - "Module 46"
Cohesion: 0.10
Nodes (20): compilerOptions, allowSyntheticDefaultImports, declaration, emitDecoratorMetadata, esModuleInterop, experimentalDecorators, incremental, isolatedModules (+12 more)

### Community 47 - "Module 47"
Cohesion: 0.19
Nodes (12): Method, PosPage(), SaleReceipt(), amounts(), eur(), Product, r2(), Sale (+4 more)

### Community 48 - "Module 48"
Cohesion: 0.12
Nodes (5): DbModule, normalize(), PrismaDbService, HelloController, DbService

### Community 49 - "Module 49"
Cohesion: 0.10
Nodes (19): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+11 more)

### Community 50 - "Module 50"
Cohesion: 0.20
Nodes (18): payAccount(), vatCollected(), buildFec(), clean(), docLines(), E, FecInput, FecLine (+10 more)

### Community 51 - "Module 51"
Cohesion: 0.17
Nodes (4): checkPassword(), identity(), toPublic(), UsersService

### Community 52 - "Module 52"
Cohesion: 0.11
Nodes (18): dependencies, @nestjs/common@^12.0.1, @nestjs/core@^12.0.1, @nestjs/platform-express@^12.0.1, @node-rs/argon2@^2.2.2, @prisma/adapter-mariadb@^7.10.1, @prisma/client@^7.10.1, reflect-metadata@^0.2.2 (+10 more)

### Community 53 - "Module 53"
Cohesion: 0.22
Nodes (4): AccountController, actor(), sha256(), UsersController

### Community 54 - "Module 54"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 55 - "Module 55"
Cohesion: 0.22
Nodes (4): EInvoiceInput, clean(), EInvoiceService, InvoicesService

### Community 76 - "Module 76"
Cohesion: 0.15
Nodes (8): Catalog, IntakeModal(), Kind, QuickAdd(), DOTS, PatternLock(), Props, ClientLite

### Community 77 - "Module 77"
Cohesion: 0.13
Nodes (14): author, description, @nestjs/mau@^0.0.6, ts-loader@^9.5.2, tsconfig-paths@^4.2.0, @types/express@^5.0.0, license, name (+6 more)

### Community 78 - "Module 78"
Cohesion: 0.26
Nodes (14): a2(), a4(), B2B_NOTES, buildCiiXml(), EParty, esc(), PAY_CODE, PayMethod (+6 more)

### Community 79 - "Module 79"
Cohesion: 0.23
Nodes (11): AccountingPage(), Agg, Check, iso(), pad(), presets(), Summary, downloadFile() (+3 more)

### Community 80 - "Module 80"
Cohesion: 0.14
Nodes (14): scripts, build, deploy, format, lint, start, start:debug, start:dev (+6 more)

### Community 81 - "Module 81"
Cohesion: 0.14
Nodes (13): compilerOptions, emitDecoratorMetadata, esModuleInterop, experimentalDecorators, jsx, module, outDir, rootDir (+5 more)

### Community 83 - "Module 83"
Cohesion: 0.20
Nodes (8): ApiError, Account, Expense, ExpensesPanel(), add(), remove(), localToday(), PAY

### Community 84 - "Module 84"
Cohesion: 0.20
Nodes (10): @nestjs/common, main, name, peerDependencies, @nestjs/common@*, private, scripts, build (+2 more)

### Community 85 - "Module 85"
Cohesion: 0.18
Nodes (6): AuthUser, CurrentUser, DbService, IS_PUBLIC, ModuleManifest, ROLES

### Community 86 - "Module 86"
Cohesion: 0.18
Nodes (10): compilerOptions, declaration, esModuleInterop, module, outDir, rootDir, skipLibCheck, strict (+2 more)

### Community 87 - "Module 87"
Cohesion: 0.24
Nodes (10): emptyForm(), Form, InventoryPage(), adjust(), save(), transfer(), Item, money() (+2 more)

### Community 88 - "Module 88"
Cohesion: 0.20
Nodes (10): @nestjs/common, main, name, peerDependencies, @nestjs/common@*, private, scripts, build (+2 more)

### Community 89 - "Module 89"
Cohesion: 0.18
Nodes (10): compilerOptions, declaration, esModuleInterop, module, outDir, rootDir, skipLibCheck, strict (+2 more)

### Community 90 - "Module 90"
Cohesion: 0.33
Nodes (3): PosController, trace(), who()

### Community 91 - "Module 91"
Cohesion: 0.22
Nodes (4): config, decodeBase64AsWasm(), LogOptions, PrismaClientConstructor

### Community 92 - "Module 92"
Cohesion: 0.25
Nodes (6): config, { config: tsconfig }, jest@^30.0.0, ts-jest@^29.4.0, jest, ts-jest

### Community 93 - "Module 93"
Cohesion: 0.25
Nodes (7): name, private, scripts, build, dev:api, dev:web, workspaces

### Community 94 - "Module 94"
Cohesion: 0.29
Nodes (6): env, node, rules, typescript/no-explicit-any, typescript/no-floating-promises, $schema

### Community 96 - "Module 96"
Cohesion: 0.29
Nodes (6): compilerOptions, rootDir, exclude, extends, include, ./tsconfig.json

### Community 97 - "Module 97"
Cohesion: 0.33
Nodes (5): collection, compilerOptions, deleteOutDir, $schema, sourceRoot

### Community 98 - "Module 98"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 99 - "Module 99"
Cohesion: 0.33
Nodes (5): name, private, scripts, build, version

### Community 100 - "Module 100"
Cohesion: 0.40
Nodes (4): dotenv@^18.0.9, prisma@^7.10.1, dotenv, prisma

### Community 108 - "Module 108"
Cohesion: 0.40
Nodes (3): Api, register(), HelloPage()

### Community 121 - "Module 121"
Cohesion: 0.50
Nodes (3): name, private, version

### Community 122 - "Module 122"
Cohesion: 0.67
Nodes (3): PrismaClientBaseOptions, PrismaClientOptionsWithAccelerateUrl, PrismaClientOptionsWithAdapter

## Knowledge Gaps
- **1 isolated node(s):** `./tsconfig.json`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 2335 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **64 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@prisma/client` connect `Module 52` to `Module 0`, `Module 1`, `Module 3`, `Module 4`, `Module 5`, `Module 6`, `Module 7`, `Module 8`, `Module 9`, `Module 10`, `Module 11`, `Module 12`, `Module 14`, `Module 15`, `Module 16`, `Module 17`, `Module 18`, `Module 19`, `Module 20`, `Module 22`, `Module 23`, `Module 24`, `Module 25`, `Module 40`, `Module 77`, `Module 91`?**
  _High betweenness centrality (0.279) - this node is a cross-community bridge._
- **What connects `./tsconfig.json` to the rest of the system?**
  _1 weakly-connected nodes found - possible missing edges._
- **Should `Module 0` be split into smaller, more focused modules?**
  _Cohesion score 0.013422818791946308 - nodes in this community are weakly interconnected._
- **Why does `Body()` connect `Module 35` to `Module 2`, `Module 38`, `Module 39`, `Module 41`, `Module 43`, `Module 47`, `Module 79`, `Module 48`, `Module 82`, `Module 53`, `Module 90`, `Module 27`, `Module 28`, `Module 31`?**
  _High betweenness centrality (0.156) - this node is a cross-community bridge._
- **Should `Module 1` be split into smaller, more focused modules?**
  _Cohesion score 0.02127659574468085 - nodes in this community are weakly interconnected._
- **Why does `createPrismaClient()` connect `Module 2` to `Module 21`, `Module 38`?**
  _High betweenness centrality (0.140) - this node is a cross-community bridge._
- **Should `Module 2` be split into smaller, more focused modules?**
  _Cohesion score 0.05411392405063291 - nodes in this community are weakly interconnected._