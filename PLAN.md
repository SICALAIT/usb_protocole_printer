# Module usb_protocole — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter un `printer_type = 'usb'` au POS v20 piloté en WebUSB depuis le navigateur (bouton « Connect USB-printer » + page de test « Connexion OK » via le bouton Test natif), gabarit `pos_imin`.

**Architecture:** Un module qui hérite `pos.printer` (selection_add + identité device), une couche device WebUSB réutilisée par le widget de réglages et par le patch du Test natif, deux vues héritées (fiche imprimante, réglages POS). Phase 1 = backend seulement ; phase 2 (hors plan) branchera l'impression réelle sur `BasePrinter`/`PosTicketPrinterPlugin`.

**Tech Stack:** Odoo 20 (Python + OWL hoot), WebUSB (`navigator.usb`), ESC/POS en transfert bulk.

**Spec:** `usb_protocole/CAHIER_DES_CHARGES.md` (le plan s'appuie dessus ; tout le travail dans `/home/odoo-dev/git/psbe-sicalait/usb_protocole`).

## Global Constraints

- Dépendance unique : `point_of_sale` ; version module `20.0.1.0.0` ; catégorie `Sales/Point of Sale`.
- Aucune modification des sources Odoo (core/enterprise) — anti-but du spec.
- Popup de sélection **sans filtre** : `navigator.usb.requestDevice({filters: []})` ; détection ESC/POS après sélection.
- Reconnaissance et page de test en **écriture seule** (pas de bulk IN / DLE EOT en phase 1).
- Texte papier en **ASCII pur** (`TextEncoder`), pas de support GBK phase 1. Coupe partielle `GS V 1` (`\x1dV\x01`), init `ESC @` (`\x1b@`).
- HTTPS + navigateur Chromium requis ; échecs = notification explicite, jamais silencieuse ni crash.
- Identité device : `usb_vendor_id`/`usb_product_id` hexa minuscule sur 4 chiffres préfixés `0x` (ex. `'0x0483'`), `usb_serial` optionnel ; une fiche = un même (vid/pid) par machine, ambiguïté → dernier device autorisé + notification.
- Environnement de test : `cd /home/odoo-dev/git/odoo20 && /home/odoo-dev/venv/env20/bin/python odoo-bin -c /home/odoo-dev/git/psbe-sicalait/odoo20_sicalait.conf -d v20_test_usbprotocole -i usb_protocole -u usb_protocole --test-tags /usb_protocole --stop-after-init` (crée la base à la première exécution ; si Chrome headless indisponible, les tests JS sont vérifiés manuellement sur `/web/tests?module=usb_protocole`).
- Commits : message en français, préfixe `[NOUV]`, finir avec `Co-Authored-By: Claude Code <noreply@anthropic.com>`.
- Libellés UI en anglais (standard Odoo, traduits ensuite), textes de notification orientés utilisateur.

## Review Focus

1. Périphérique **sans endpoint bulk out** choisi dans le popup (souris, clé USB) → `open()` renvoie faux, notification d'échec, pas d'exception. Test : hoot fake device sans endpoint bulk (Task 2, `test open returns false`).
2. **Imprimante débranchée** au moment du Test natif (aucun device autorisé) → notification « non appairée sur ce navigateur », pas d'exception. Test : hoot `printTestPage` sans device (Task 2, `test printTestPage without device`).
3. **Fiche existante même identité** (vid/pid, serial) → mise à jour, jamais de duplication. Test : hoot `matchPrinterRecord` + recherche par (vid, pid, serial) (Task 2, `test identity match`).
4. `printer_type = 'usb'` avec `use_type != 'receipt'` → `ValidationError`. Test : py `test_usb_receipt_only` (Task 1).
5. Navigateur **non compatible** (pas HTTPS ou pas `navigator.usb`) → notification danger bloquante, pas de crash. Test : hoot `checkCompatible` (Task 3, `test checkNotifications`).

---

### Task 1: Squelette module + modèle `pos.printer` USB

**Files:**
- Create: `__manifest__.py`, `__init__.py`, `models/__init__.py`, `models/pos_printer.py`, `tests/__init__.py`, `tests/test_pos_printer.py`

**Interfaces:**
- Produces: modèle `pos.printer` avec `printer_type` valant `'usb'` et champs `usb_vendor_id`, `usb_product_id`, `usb_serial`, `usb_product_name` (Char). Manifest avec les buckets d'assets décrits ci-dessous (toutes les tâches JS d'après en héritent sans retoucher le manifest, sauf i18n Task 6).

- [ ] **Step 1: Write the failing test** — `tests/test_pos_printer.py` :

```python
from odoo import Command, tests
from odoo.exceptions import ValidationError


class TestPosPrinterUsb(tests.TransactionCase):
    def test_usb_receipt_only(self):
        with self.assertRaises(ValidationError):
            self.env['pos.printer'].create({'name': 'Usb 1', 'printer_type': 'usb', 'use_type': 'preparation'})

    def test_usb_receipt_accepted(self):
        printer = self.env['pos.printer'].create({'name': 'Pos-80', 'printer_type': 'usb', 'use_type': 'receipt'})
        self.assertTrue(printer.id)

    def test_usb_load_pos_data_fields(self):
        fields = self.env['pos.printer']._load_pos_data_fields(self.env['pos.config'])
        for field in ['usb_vendor_id', 'usb_product_id', 'usb_serial', 'usb_product_name']:
            self.assertIn(field, fields)
```

- [ ] **Step 2: Run to verify it fails** — commande des contraintes globales. Expected: FAIL (`module not installed` / champs absents).
- [ ] **Step 3: Implement.** `__manifest__.py` : `name: 'POS USB Printer'`, `version: '20.0.1.0.0'`, `depends: ['point_of_sale']`, `assets` : `web.assets_backend: ['usb_protocole/static/src/**/*']`, `point_of_sale._assets_pos: ['usb_protocole/static/src/app/utils/webusb_printer.js']`, `web.assets_unit_tests: ['usb_protocole/static/tests/**/*']`. `models/pos_printer.py` : copie de `pos_imin/models/pos_printer.py` — `selection_add=[('usb', 'USB')], ondelete={'usb': 'set default'}` sur `printer_type` ; 4 champs Char ; contrainte `_constrains_usb_printer` (copie `_constrains_imin_printer`) ; override `_load_pos_data_fields` = `super() + 4 champs`. `__init__.py` : imports `models/`.
- [ ] **Step 4: Run to verify it passes.** Expected: 3 tests PASS.
- [ ] **Step 5: Commit** `[NOUV] usb_protocole 20.0.1.0.0 : modele pos.printer type usb (champs identite WebUSB, contrainte receipt, chargement POS) + tests`.

### Task 2: Couche device WebUSB + faux device + tests JS

**Files:**
- Create: `static/src/app/utils/webusb_printer.js`, `static/tests/fake_usb_device.js`, `static/tests/webusb_printer.test.js`

**Interfaces:**
- Consumes: rien.
- Produces (exact, utilisé par Tasks 3-4) :
  - `WebUsbEscposDevice.request()` → `USBDevice | null` (popup `{filters: []}`).
  - `WebUsbEscposDevice.getAuthorized()` → tableau de `USBDevice` (vide si `navigator.usb` absent).
  - `WebUsbEscposDevice.identity(device)` → `{vendorId: string|null, productId: string|null, serial: string|boolean|undefined, productName: string|boolean|undefined}` (hexa `'0x%04x'` minuscule).
  - `WebUsbEscposDevice.composeTestPage(printerName: string)` → `Uint8Array` (init `0x1b 0x40`, lignes « TEST USB PRINTER / nom / date / CONNEXION OK », 4 LF, coupe `0x1d 0x56 0x01`).
  - `WebUsbEscposDevice.matchPrinterRecord(record: {usb_vendor_id, usb_product_id, usb_serial}, identity)` → booléen (vid et pid requis ; si `record.usb_serial` et `identity.serial` tous deux renseignés : égaux).
  - `printTestPage(printer: {name, usb_vendor_id, usb_product_id, usb_serial}, {device?: USBDevice})` → `Promise<{ok: boolean, status: 'printed' | 'not_paired' | 'not_compatible' | 'open_failed', error?: string}>` — si `device` absent : cherche dans `getAuthorized()` avec `matchPrinterRecord`, prend le **dernier** trouvé ; ouvre, écrit `composeTestPage`, ferme.

- [ ] **Step 1: Write the failing tests** — hoot (`describe.current.tags("headless")`), faux device calqué sur `iot_webserial/static/tests/fake_serial_port.js` : un `FakeUSBDevice` avec `configuration.interfaces` paramétrables (chaque interface : `interfaceClass`, `endpoints[{type: 'bulk'|'interrupt', direction: 'out'|'in'}]`), `open()`, `transferOut(endpoint, bytes)` qui accumule `Uint8Array` dans `this.sent` (tableau de tableaux), `opened`, `claimedInterface`. Assertions :
  1. `composeTestPage('Pos-80')` : commence par `0x1b, 0x40`, finit par `0x1d, 0x56, 0x01`, contient l'ASCII de `'CONNEXION OK'` (TextDecoder sur le buffer).
  2. `identity` : pour `{vendorId: 1155, productId: 4660, serialNumber: 'SN1', productName: 'POS-80'}` → `'0x0483'`, `'0x1234'`, `'SN1'`, `'POS-80'` ; sans `productName` → `false`.
  3. `matchPrinterRecord` : `({usb_vendor_id:'0x0483', usb_product_id:'0x1234'}, identity)` vrai ; pid différent → faux ; `usb_serial: 'X'` vs `serial: 'SN1'` → faux ; les deux `false` → vrai.
  4. `open()` sur device à 2 interfaces (une classe `0xff` avec bulk out, une classe 7) → vrai et une interface claimée.
  5. `open()` sur device sans endpoint bulk out → faux, `claimedInterface` null.
  6. `printTestPage(printerRecord, {})` sans device autorisé → `{ok: false, status: 'not_paired'}` sans exception.
  7. `printTestPage(printerRecord, {device})` avec fake bulk → `{ok: true, status: 'printed'}` et le buffer contient `CONNEXION OK` ; device close() appelé.
- [ ] **Step 2: Run to verify they fail** — commande des contraintes globales. Expected: FAIL (module absent).
- [ ] **Step 3: Implement** `webusb_printer.js` exactement selon les signatures produites ci-dessus. Détails figés : l'ouverture itère `device.configuration.interfaces`, claim la première interface fournissant un endpoint bulk `out`, sinon `return false` ; `write(bytes)` : `await device.transferOut(endpointNumber, bytes)` ; ferme toujours dans `finally` de `printTestPage` ; erreurs `navigator.usb` attrapées → `{ok:false, status:'not_compatible'|'open_failed', error: String(e)}`.
- [ ] **Step 4: Run to verify they pass.** Expected: 7 tests PASS.
- [ ] **Step 5: Commit** `[NOUV] usb_protocole : couche device WebUSB (ESC/POS bulk out, identite 0x%04x, page de test) + faux device + 7 tests hoot`.

### Task 3: Widget réglages « Connect USB-printer » + héritage vue réglages

**Files:**
- Create: `static/src/backend/connect_usb_printer/connect_usb_printer.js`, `static/src/backend/connect_usb_printer/connect_usb_printer.xml`
- Modify (create): `views/res_config_settings_views.xml`

**Interfaces:**
- Consumes: `WebUsbEscposDevice.request()`, `.identity()`, `.matchPrinterRecord()`, `.composeTestPage()`, `printTestPage` (Task 2).
- Produces : widget registre `view_widgets`, clé `'usb_protocole.connect_usb_printer'` ; classe `ConnectUsbPrinter` (exportée, réutilisée par Task 5) ; méthode `async pickAndRegister(record = null)` — `record = null` (réglages) : crée/met à jour la fiche + lie la caisse ; `record` (fiche imprimante, Task 5) : écrit l'identité via `record.update(...)`. Retour : `{ok: boolean, printerId?: number, status: 'printed'|'not_compatible'|'open_failed'|'not_paired'}`.

- [ ] **Step 1: Write the failing test** — hoot dans `static/tests/connect_usb_printer.test.js` : instance `ConnectUsbPrinter` instanciée légèrement (méthodes seules, sans OWL env pour `checkCompatible`) : `checkCompatible()` renvoie faux à la fois si `navigator.usb` est absent et si `window.isSecureContext` est faux, avec notification type `danger`. (Montage complet du widget : pas de test hoot, la vérification est la checklist matérielle de la Task 6.)
- [ ] **Step 2: Run to verify it fails.** Expected: FAIL.
- [ ] **Step 3: Implement.** Template : `<button type="button" class="btn btn-primary" t-att-disabled="loading()" t-on-click="onClick">Connect USB-printer</button>` (gabarit `iot_webserial.ConnectWebSerialScale`). JS : `setup()` → `NotificationPlugin` + `useService("orm")` + signal `loading` ; `checkCompatible()` calqué sur `checkBrowserCompatibility` d'`iot_webserial` ; `onClick()` : compatible ? → `pickAndRegister(null)` : `request()` → null ? notification warning « No device was selected. » → sinon `printTestPage(fiche éphémère, {device})` ; selon `status` : notification success « Test print sent. » / warning « not paired » / danger. Puis orm : chercher fiche `[['printer_type', '=', 'usb'], ['usb_vendor_id', '=', vendorId], ['usb_product_id', '=', productId]]`, dédoublonner via `matchPrinterRecord` (serial) ; trouvée → `write` (rafraîchir `usb_serial`/`usb_product_name`) ; absente → `create` avec `name: productName || 'Printer USB'`, `use_type: 'receipt'`, `printer_type: 'usb'` ; lier : si `this.props.record.data.pos_config_id` valide (id > 0) → `this.orm.write('pos.config', [configId], {receipt_printer_ids: [[4, printerId]]})` ; sinon notification info « Ajoutez-la via Receipt Printers » ; succès final : « USB printer saved. »
- `views/res_config_settings_views.xml` : `<record model="ir.ui.view" id="usb_protocole_res_config_settings_form">`, `model='res.config.settings'`, `inherit_id='point_of_sale.res_config_settings_view_form'` (celle de `point_of_sale/views/res_config_settings_views.xml:3`) ; xpath : `//setting[@id="pos_other_devices"]` `position="after"` — non : placer à la suite du *USB Scale* ; le setting USB Scale n'a pas d'`@id`, cibler `//block[@id="pos_connected_devices_section"]/setting[last()]` `position="after"` (le dernier setting du bloc est précisément *USB Scale*) → `<setting string="USB Printer" help="Connect a USB receipt printer directly via the browser"><widget name="usb_protocole.connect_usb_printer"/></setting>`. En cas d'ambiguïté à l'exécution, vérifier l'arch via `odoo shell` sur `v20_test_usbprotocole` avant de figer le xpath.
- [ ] **Step 4: Run to verify it passes** (tests hoot de `checkCompatible`) + upgrade module sur `v20_test_usbprotocole` (vue installée sans erreur). Expected: PASS + upgrade OK.
- [ ] **Step 5: Commit** `[NOUV] usb_protocole : bouton Connect USB-printer dans les reglages POS (appairage + creation fiche + liage caisse) + vue heritee`.

### Task 4: Patch du Test natif (« Connexion OK » pour `printer_type = usb`)

**Files:**
- Create: `static/src/backend/test_usb_printer/test_usb_printer.js`

**Interfaces:**
- Consumes: `printTestPage` (Task 2) ; `TestEPos` de `@point_of_sale/backend/test_epos/test_epos`.
- Produces : `patch(TestEPos.prototype, ...)` — `getPrinterDataUsb(printer_id)`, `_printTo(printer_id)` : branche `printer_type === 'usb'` (sinon `super`).

- [ ] **Step 1: Implement** (calqué sur `pos_imin/static/src/backend/test_imin/test_imin.js` — pas de test hoot : ce patch n'est vérifiable qu'en montée réelle, checklist Task 6) : `getPrinterDataUsb` lit `['name', 'printer_type', 'usb_vendor_id', 'usb_product_id', 'usb_serial', 'usb_product_name']` sur `pos.printer` (ou `this.props.record.data`), sinon données de la fiche courante ; `_printTo` : `printer_type !== 'usb'` → `super._printTo(...arguments)` et `return` ; sinon `printTestPage(printer, {})` — `printed` → success « Connexion OK — page de test imprimée. » ; `not_paired` → warning « Imprimante non appairée sur ce navigateur (connectez-la via le bouton USB Printer). » ; `open_failed`/`not_compatible` → danger avec `error` ; **aucun appel à la branche ePoS** en type usb (pas de message « add an IP address »).
- [ ] **Step 2: Upgrade module** sur `v20_test_usbprotocole` et vérifier le chargement JS (aucune erreur console d'assets). Expected: upgrade OK.
- [ ] **Step 3: Commit** `[NOUV] usb_protocole : Test natif ePoS prolonge au type usb (page de test CONNEXION OK par WebUSB)`.

### Task 5: Vue fiche imprimante (mode usb) + bouton d'appairage sur fiche

**Files:**
- Create: `views/pos_printer_views.xml`
- Modify (create): `static/src/backend/connect_usb_printer/connect_usb_printer_form.js` (dans le même fichier `connect_usb_printer.js` possible si plus simple — choisir et le noter)

**Interfaces:**
- Consumes: `ConnectUsbPrinter.pickAndRegister(record)` (Task 3) ; vue `point_of_sale.view_pos_printer_form`.
- Produces : widget `view_widgets` clé `'usb_protocole.connect_usb_printer_form'` ; fiches `usb` affichées avec l'identité appairée.

- [ ] **Step 1: Implement la vue** (gabarit `pos_imin/views/pos_printer_views.xml`) : héritage de `view_pos_printer_form` — `printer_type` : `invisible="False"` ; `printer_ip` : `invisible="printer_type != 'epson_epos' or printer_type == 'usb'"` (redundant volontaire, garde lisible) ; `use_lna` : `invisible="printer_type != 'epson_epos'"` (à la iMin) ; `use_cashdrawer` : garde natif ; groupe USB : `<group name="usb_device" invisible="printer_type != 'usb'">` avec les 4 champs `usb_*` readonly + `<widget name="usb_protocole.connect_usb_printer_form"/>`. List `view_pos_printer` : rien à changer (montre déjà `printer_type`).
- [ ] **Step 2: Implement le widget fiche** : bouton template `Connect USB-printer`, texte « Re-connect USB-printer » ; `onClick` : `_t` message d'aide ; `const result = await this.pickAndRegister(this.props.record)` ; sur succès : `record.update({usb_vendor_id, usb_product_id, usb_serial, usb_product_name})` + notification success « USB printer paired. » ; échec : warning/danger selon `status`. Visible seulement dans les fiches (button rendu par le groupe USB).
- [ ] **Step 3: Upgrade module** sur `v20_test_usbprotocole` et ouvrir la fiche : formulaire sans erreur, groupe USB masqué pour `epson_epos`, visible pour `usb`. Expected: upgrade OK.
- [ ] **Step 4: Commit** `[NOUV] usb_protocole : vue fiche impr. (type usb : identite readonly + re-appairage), bloc IP/LNA masqués`.

### Task 6: i18n FR, checklist matérielle, compte rendu

**Files:**
- Create: `i18n/fr.po`, `COMPTE_RENDU.md`

- [ ] **Step 1: i18n** — `i18n/fr.po` : toutes les chaînes du module (champs `USB Vendor ID`→`ID Fabricant USB`…, boutons, notifications). Vérifier : `--test-tags` ne casse pas, `msgfmt -c i18n/fr.po` passe.
- [ ] **Step 2: Checklist matérielle** sur l'appPOS80AM-USB branchée (Navigateur Chromium, HTTPS, instance 8069/DB du client) : 1) réglages POS → bouton → popup liste l'imprimante → sélectionner ; 2) page de test **« CONNEXION OK »** sort sur papier avec coupe ; 3) fiche créée avec identité, liée à la caisse ; 4) bouton **Test natif** sur la fiche → page de test à nouveau ; 5) Test natif depuis `pos.config` (test toutes imprimantes) ; 6) débrancher l'imprimante → Test natif → notification « non appairée » **sans crash** ; 7) re-brancher → fiche → bouton fiche → re-appairage ; 8) une fiche déjà existante même identité → bouton réglages → mise à jour (pas de doublon). Toute anomalie : la noter dans `COMPTE_RENDU.md` (détails du device si échec : vid/pid réels, interfaces exposées).
- [ ] **Step 3: Commit** `[NOUV] usb_protocole : i18n fr + verification materielle pos-80 (compte rendu)`.

---

### Task 7: Phase 2 — impression réelle des tickets (`UsbPrinter extends BasePrinter` + patch du plugin natif)

**Files:**
- Create: `static/src/app/utils/usb_printer.js` (adaptateur runtime, dans `point_of_sale._assets_pos`)
- Create: `static/src/app/plugins/pos_ticket_printer_plugin.js` (patch de `PosTicketPrinterPlugin.createPrinterInstance`, dans `point_of_sale._assets_pos`)
- Modify: `__manifest__.py` (les 2 fichiers ajoutés au bucket `point_of_sale._assets_pos`; `version: '20.0.2.0.0'`), `i18n/fr.po` (nouveaux msgids), `COMPTE_RENDU.md` (§ phase 2)

**Interfaces:**
- Consumes: `WebUsbEscposDevice` (getAuthorized, matchPrinterRecord, open, write, close — Task 2) ; `BasePrinter` natif (`@point_of_sale/app/utils/printer/base_printer`) ; gabarits : `pos_imin/static/src/app/{utils/imin_printer.js,plugins/pos_ticket_printer_plugin.js}`.
- Produces (le plugin natif appelle `print(image)`, `openCashbox()`, `getResultsError()`) : `export class UsbPrinter extends BasePrinter` — `setup({printer})` (`usb_*` identité + `style` natif) ; `openCashbox()` (frame `ESC p \x00 \x19 \xfa` uniquement si `use_cashdrawer`) ; `sendPrintingJob(img)` → `{result, errorCode, canRetry: true}` ; `getResultsError(printResult)` (styles pos_imin : device non appairé/papier/erreur inconnue). Helper exporté `canvasToEscposRaster(canvas) → Uint8Array` : dithering Floyd-Steinberg (recopie fidèle du `canvasToRaster` natif d'`epson_printer.js`), encodage ESC/POS raster `GS v 0` : `0x1d 0x76 0x30 0x01` + `xL xH yL yH` + data bit-packed (1 bit = noir à 1, 8 dots/ligne). Patch plugin : `printer_type === 'usb'` → `new UsbPrinter({ printer })` (toujours — le device éventuellement absent produit un échec propre dans `sendPrintingJob`, jamais `false`), sinon `super`.
- Détection device dans `sendPrintingJob` : `getAuthorized()` filtré par `matchPrinterRecord(identity)` (même règle « dernier trouvé » que `printTestPage`) ; aucun device → `{result: false, errorCode: 'NOT_PAIRED', canRetry: true}`.

- [ ] **Step 1: Write the failing tests** — hoot (`static/tests/usb_printer.test.js`) + harnais node (technique établie,voir task-2/3-report.md) : 1) `canvasToEscposRaster` sur un canvas 16x2 fake (pixels 4x8 noirs puis blancs) → header `1d 76 30 01`, dimensions bytes correctes, octets de data conformes (noir = bit 1) ; 2) `UsbPrinter.sendPrintingJob` sans device autorisé → `{result: false, errorCode: 'NOT_PAIRED'}` sans exception, device close() jamais appelé ; 3) avec fake device bulk-out → écritures = header + raster, `close()` appelé, `{result: true}` ; 4) patch `createPrinterInstance` : `usb` → instance `UsbPrinter`, `epson_epos`/autre → `super` ; 5) `openCashbox` : frame ESC p écrite uniquement si `use_cashdrawer` ; 6) `getResultsError('NOT_PAIRED')` → message « non appairée ».
- [ ] **Step 2: Run to verify it fails** (harnais + upgrade) — puis implémentation, GREEN.
- [ ] **Step 3: Manifest + i18n + upgrade** : bucket `_assets_pos`, version 20.0.2.0.0, nouveaux msgids FR ; upgrade sur `v20_test_usbprotocole` + bundles JS compilés.
- [ ] **Step 4: Commit** `[NOUV] usb_protocole 20.0.2.0.0 : phase 2 — impression reelle des tickets (BasePrinter usb, raster GS v 0, punch cashdrawer, patch plugin natif)`.

### Task 8: Gabarit natif — fiche USB « comme le natif » (pos_iot) + descriptions d'aide

**Files:**
- Modify: `views/pos_printer_views.xml`, `models/pos_printer.py` (help=), `i18n/fr.po`, `COMPTE_RENDU.md` (§), `__manifest__.py` (`version: '20.0.2.0.1'`)

**Interfaces:**
- Consumes: rien de nouveau.
- Produces: fiche imprimante USB affichée au gabarit natif `pos_iot`/`obox` — les 4 champs `usb_*` **directement dans le groupe principal** de la fiche (après `is_split_per_product`), un champ par ligne, **libellés automatiques** restitués (« Type : », « ID Fabricant USB : », …), aucun sous-groupe ; widget de re-appairage conservé ; aides (`help=`) posées sur les 4 champs usb dans le modèle.

- [ ] **Step 1: Vue** — remplacer le bloc `<group name="usb_device">` par les 4 champs déclarés à la suite (gabarit pos_iot : `<field .../>` direct, `invisible="printer_type != 'usb'"`, conservés `readonly="1" force_save="1"`), suivi du widget ; chaque champ une ligne, libellés natifs automatiques.
- [ ] **Step 2: Modèle** — `help=` sur les 4 champs (textes : identité appairée « sert à retrouver l'imprimante automatiquement à l'ouverture de la caisse » ; product_name = nom produit renvoyé par le device).
- [ ] **Step 3: i18n + CR** — fr.po : les 4 helps ; CR § phase 2 note le gabarit.
- [ ] **Step 4: Vérifs** — upgrade `v20_test_usbprotocole` clean ; arch combinée : chaque champ une ligne avec label, aide présente ; hoot/nodes regressions (rien touché côté JS).
- [ ] **Step 5: Commit** `[NOUV] usb_protocole 20.0.2.0.1 : fiche usb au gabarit natif (pos_iot) + descriptions d'aide`.

### Task 9: Journalisation serveur des erreurs de connexion WebUSB

**Files:**
- Create: `controllers/__init__.py`, `controllers/log.py`, `static/src/app/utils/webusb_log.js` (helper post log), Modify: `__manifest__.py` (version `20.0.3.0.0`, controllers + assets), les 3 JS (connect_usb_printer.js, test_usb_printer.js, usb_printer.js), `i18n/fr.po` (aucun msgid nouveau attendu), `COMPTE_RENDU.md` (§)

**Interfaces:**
- Produces: route JSON `POST /usb_protocole/log` (`auth="user"`, type `json`), payload `{printer?: string, action: 'pair'|'test'|'print', status: string, error?: string, vendor_id?: string, product_id?: string}` ; côté serveur `_logger.warning("USB Printer %s: %s status=%s error=%s device=(%s,%s)", ...)` sous logger `odoo.addons.usb_protocole` → visible `journalctl -u odoo20` (WARNING). Helper client `logWebUsbError(...)` (fire-and-forget, jamais d'erreur remontée ni de doublon de notification).
- Appels journalisés aux 3 sites d'erreur : `ConnectUsbPrinter.pickAndRegister` (échecs open/RPC), `TestEPos._printTo` branche usb (statuts non-`printed`), `UsbPrinter.sendPrintingJob`/openCashbox runtime (échecs device).

- [ ] **Step 1: Route + helper + 3 sites d'appel** ; fail-silent (aucune exception client, log serveur best-effort avec try/catch).
- [ ] **Step 2: Vérifs** — upgrade propre v20_test + `mydb20` ; simulate route via odoo shell/curl auth-free? (auth=user : vérifier la route existe + payload loggé au niveau WARNING via un appel shell `env['ir.http']`… preuve : appel direct de la fonction log du module depuis odoo shell), bundles recompilés, harnais régressions 9/9 (JS étendu au harnais existant si trivial).
- [ ] **Step 3: Commit** `[NOUV] usb_protocole 20.0.3.0.0 : journalisation serveur des erreurs WebUSB (route /usb_protocole/log, WARNING odoo.addons.usb_protocole, 3 sites d'appel)`.

---

**Auto-review fait au moment de la rédaction :** couverture spec Task par Task (modèle→1, device→2, bouton+liage→3, Test natif→4, fiche+re-appairage→3/5, i18n/matériel→6, phase 2→7, gabarit natif→8) ; signatures croisées réutilisées sans renommage (`matchPrinterRecord`, `pickAndRegister`, `printTestPage`, `UsbPrinter`, `canvasToEscposRaster`).
