# Design — module `usb_protocole` : imprimante ticket USB (WebUSB) pour POS v20

Statut : proposition (en cours de relecture par un bâtisseur).
Dossier cible : `psbe-sicalait/usb_protocole` (module Odoo v20, dépend `point_of_sale`).
Référence centrale : le gabarit de `odoo20/addons/pos_imin` (précédent natif d'imprimante tierce sans IoT Box), et pour le bouton de réglages, `iot_webserial/static/src/widgets/connect_web_serial_scale/`.

## Objet et pourquoi

Brancher une imprimante ticket USB (cible : appPOS80AM-USB, thermique ESC/POS) **directement depuis le navigateur du point de vente**, sans IoT Box et sans toucher au core. L'objectif du premier livrable est la **vérification de la connexion** : un bouton « Connect USB-printer » dans les réglages POS, puis l'émission d'une **page de test « Connexion OK »** via le bouton Test natif d'Odoo. L'imprimante doit remonter dans la caisse comme une imprimante ticket standard (`Receipt Printers`, données POS, bouton Test natif), pour s'insérer plus tard dans le flux d'impression standard sans rediscuter l'architecture.

## Buts, non-buts, anti-buts

**Buts**
- Bouton `Connect USB-printer` dans les réglages POS (bloc *Connected Devices*), même gabarit UX que « Connect USB Scale » (popup navigateur de sélection, notifications de succès/échec).
- Appairage **WebUSB** : `navigator.usb.requestDevice()` avec filtre classe printer ; envoi de commandes ESC/POS en transfert bulk sur l'endpoint du device.
- Nouveau `printer_type = 'usb'` sur `pos.printer` ; l'imprimante est `use_type = 'receipt'` uniquement.
- Fiche imprimante : quand `printer_type = 'usb'`, zone dédiée montrant l'imprimante USB appairée (masquer les blocs IP ePoS / LNA, à la `pos_imin`).
- Persistance de l'identité USB sur la fiche (vendorId, productId, numéro de série optionnel, nom du produit) : le navigateur n'autorise l'accès qu'après popup et par navigateur ; la fiche mémorise l'identité pour le re-retrouver. Le **re-branchement automatique en caisse** (service `point_of_sale._assets_pos` qui ré-tablit la connexion via `navigator.usb.getDevices()` à l'ouverture, gestion des déconnexions) appartient à la **phase 2**, faute de consommateur dans ce livrable.
- Page de test par le bouton **Test natif** (`point_of_sale/backend/test_epos/test_epos.js`) : sur `printer_type = 'usb'`, envoyer du texte ESC/POS sur papier (titre, nom de l'imprimante, date, « Connexion OK », feed, coupe partielle) et notification de succès/échec ; `super._printTo` sinon. Le test global depuis `pos.config` (test de toutes les imprimantes du POS) doit aussi fonctionner.
- La fiche imprimante USB apparaît dans les données de la caisse comme toute imprimante receipt (standard `_load_pos_data_*`, éventuellement étendu de nos champs).

**Non-buts (pour ce livrable)**
- L'impression réelle des tickets en caisse (rendu complet des reçus) : l'extension se fera par la suite sur les points d'extension prévus (voir « Architecture d'extension »), après validation de la page de test.
- Zebra/ePoS/imprimantes réseau : rien de nouveaux pour elles, aucun comportement existant modifié.

**Anti-buts (échec même si ça marche)**
- Modifier un fichier des sources Odoo (core, enterprise) : tout passe par un module d'extension, gabarit `pos_imin`.
- Un comportement qui contourne le popup d'autorisation du navigateur ou qui exige autre chose que HTTPS + Chromium.
- Une architecture qui empêche de brancher plus tard l'impression réelle des tickets en passant par le standard (`BasePrinter`, `PosTicketPrinterPlugin`).

## Contraintes

- Odoo 20, module 100 % natif, héritages `pos.printer` / vues / patchs JS, aucune dépendance entreprise.
- WebUSB exige **HTTPS** et un navigateur à base **Chromium** (comme Web Serial pour la balance). Vérifications à l'ouverture du bouton, message explicite sinon.
- L'appairage est par navigateur/machine : un même `pos.printer` peut devoir être appairé sur plusieurs caisses (identité device = vendorId/productId/serial, plusieurs caisses peuvent le retrouver).
- Imprimante cible : appPOS80AM-USB, ESC/POS, papier 80 mm (58 mm conservé) ; endpoint bulk `out` détecté parmi les interfaces (les appPOS exposent parfois interface CDC + interface printer classe 0x07 : détecter génériquement, priorité à l'interface classe printer, repli sur l'endpoint bulk d'une interface quelconque).

## Approches envisagées

Trois options ont été posées et discutées :

1. **Deux modules à la iot_webserial/point_of_sale** (couche WebUSB générique + colle POS) : plus fidèle à l'architecture core, mais deux modules à installer pour un besoin unique. **Écarté** — le périmètre (page de test) ne le justifie pas.
2. **Étendre `iot_webserial`** : le mauvais choix (fichier core modifié, perdu à chaque montée de version). **Anti-but.**
3. **Un seul module `usb_protocole`** : couche device WebUSB + modèle + vues + button widget + patch Test natif, gabarit `pos_imin`. **Retenue** — un seul point d'installation, tout reste dans psbe-sicalait, la couche WebUSB compacte est interne au module.

Décision du client : WebUSB (et non Web Serial comme la balance), imprimante visée appPOS80AM-USB, page de test d'abord, standard Odoo conservé.

## Parties du « comment » décidées

### Modèle — `models/pos_printer.py`
- `_inherit = 'pos.printer'` ; `printer_type` : `selection_add=[('usb', 'USB')], ondelete={'usb': 'set default'}` (copie exacte de `pos_imin/models/pos_printer.py`).
- Champs d'identité USB (nouveaux, stockés) : `usb_vendor_id = Char` (ex. `'0x0483'` ou hexa, à figer), `usb_product_id = Char`, `usb_serial = Char` (facultatif — certains appPOS n'en exposent pas ou identique), `usb_product_name = Char` (affichage).
- Contrainte : `printer_type = 'usb'` ⇒ `use_type = 'receipt'` (copie de la contrainte iMin).
- `_load_pos_data_fields` : ajouter les 4 champs USB (l'inclusion dans la caisse passe par le standard).

### Vues — `views/pos_printer_views.xml`
- Héritage de `point_of_sale.view_pos_printer_form` (gabarit `pos_imin/views/pos_printer_views.xml`) : rendre `printer_type` visible ; masquer blocs `printer_ip` / `use_lna` / LNA kanban quand `printer_type == 'usb'` ; afficher une zone « imprimante USB appairée » en lecture (nom produit + identifiants), avec le widget de connexion du module pour (re)appairer depuis la fiche elle-même.

### Réglages POS — bouton Connect USB-printer
- Héritage de `point_of_sale/views/res_config_settings_views.xml`, bloc `pos_connected_devices_section` : `<setting string="USB Printer">` avec `<widget name="usb_protocole.connect_usb_printer"/>`, placé sous le *USB Scale* natif.
- Widget JS (gabarit UX `iot_webserial.ConnectWebSerialScale`) : vérifications HTTPS/`navigator.usb` → `navigator.usb.requestDevice()` **sans filtre restrictif** — le popup navigateur liste les périphériques et l'utilisateur choisit, à l'identique de `requestPort()` pour la balance ; la détection de l'endpoint bulk ESC/POS a lieu **après** la sélection, car plusieurs imprimantes ESC/POS USB (dont des appPOS) exposent leur interface en classe vendor-specific 0xFF et un filtre `{classCode: 7}` strict les rendrait invisibles → ouverture → trame de reconnaissance ESC/POS **en écriture seule** (init + texte + coupe ; pas de lecture de status en phase 1, le succès signifie « écriture acceptée et envoyée ») → création/mise à jour de la fiche `pos.printer` (orm) avec l'identité → notification succès/échec.
- Liage automatique : si une caisse (`pos.config`) sauvegardée est atteignable depuis le contexte des réglages, la fiche créée est ajoutée à `receipt_printer_ids` de cette caisse. Si la caisse n'est pas encore sauvegardée, la fiche reste indépendante et la notification invite à l'ajouter manuellement dans « Receipt Printers » (comportement natif : ces imprimantes sont un m2m rempli à la main).
- Règle d'ambiguïté : une fiche = un (vid/pid) par machine ; si deux imprimantes identiques sont autorisées, la plus récemment connectée est prise et une notification prévient. Simplification acceptée.

### Couche device — `static/src/app/utils/webusb_printer.js`
- Classe `WebUsbEscposDevice` : helper `getAuthorizedPrinters()` (getDevices filtrés), `open()`, détection de l'endpoint bulk out, `write()` (transferts bulk, séquences d'`Uint8Array`), helpers ESC/POS (init `ESC @`, texte UTF-8 → GBK/CP437 selon printer — texte ASCII par sécurité, feed, `GS V` coupe partielle), `close()`.
- Un helper `getAuthorizedPrinters()` ne détecte que les endpoints bulk **out** ; pas de lecture (bulk IN / DLE EOT) en phase 1 — la trame de reconnaissance comme la page de test sont en écriture seule. La compatibilité device réelle (claim d'interface déjà prise par le driver d'OS, CDC composite, coupe) est validée en phase de vérification matérielle.
- Ré-utilisable par le bouton des réglages **et** le Test natif.

### Test natif — `static/src/backend/test_usb_printer/test_usb_printer.js`
- `patch(TestEPos.prototype, ...)` à la `pos_imin/backend/test_imin/test_imin.js` : brancher sur `printer_type === 'usb'` la page de test (texte ESC/POS + feed + coupe), notification explicite (« Connexion OK » imprimée, ou message d'échec selon l'erreur device), sinon `super`.

### Architecture d'extension (posée, phase 2 — impression réelle des tickets)
- Adapter `UsbPrinter extends BasePrinter` (`point_of_sale/app/utils/printer/base_printer`) : `sendPrintingJob(img)` avec conversion canvas → bitmap ESC/POS (GS v 0), `openCashbox()`, `getResultsError()`.
- Patch `PosTicketPrinterPlugin.createPrinterInstance` à la `pos_imin/static/src/app/plugins/pos_ticket_printer_plugin.js`.
- Ces deux pièces ne sont **pas** dans le premier livrable ; la conception du module (couche device réutilisée par l'adapter) ne doit pas les empêcher.

## Ce qui reste au bâtisseur

- **Vérification matérielle** : planifier explicitement une passe de validation sur l'appPOS80AM-USB réel (popup, claim d'interface, endpoint bulk, page de test, coupe). Si l'unité n'est pas encore branchée/disponible pendant le build, l'étape devient une phase dédiée avec repli : le widget doit détecter l'échec de claim/transfert et le signaler clairement dans la notification d'appairage, sans bloquer la création de la fiche. Tests unitaires avec faux device (à la `iot_webserial/static/tests/fake_serial_port.js`) couvrent les branches, pas le matériel.
- La séquence ESC/POS exacte de reconnaissance/test et l'encodage texte (ASCII par sécurité ; le support GBK complet n'est pas requis pour ce livrable).
- Le détail UX : nom par défaut de la fiche créée (nom produit du device), comportement si une fiche avec la même identité existe (Mettre à jour plutôt que dupliquer), libellés des notifications.
- L'encodage des champs hexadécimaux et leur affichage sur la fiche.
- Les tests : unitaire py sur la contrainte et les champs de chargement, JS sur la branche du Test natif avec un faux device (à la `iot_webserial/static/tests/fake_serial_port.js`).
- i18n : libellés FR.
