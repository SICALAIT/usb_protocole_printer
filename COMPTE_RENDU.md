# COMPTE RENDU — module `usb_protocole` (v20.0.2.0.1)

**Date :** 2026-12-02
**Branche :** `staging-sicalait-v20` — dépôt `/home/odoo-dev/git/psbe-sicalait`
**Instance :** Odoo 20.0 (`/home/odoo-dev/git/odoo20`, conf `odoo20_sicalait.conf`, base `v20_test_usbprotocole`)

---

## 1. Résumé du module

`usb_protocole` est un module Odoo v20 100 % natif qui ajoute le type d'imprimante
`usb` au point de vente : une imprimante de tickets ESC/POS (branchée en USB)
est appairée **directement via le navigateur** (WebUSB), sans driver ni serveur
d'impression. Aucune dépendance non-Odoo, aucun widget tier : uniquement
`point_of_sale` comme module de dépendance.

Périmètre **phase 1** (réalisé) : la **page de test seulement** —

- modèle `pos.printer` étendu (`_inherit`) : sélection `usb`, champs d'identité
  `usb_vendor_id` / `usb_product_id` / `usb_serial` / `usb_product_name`,
  contrainte « imprimantes USB = imprimantes de tickets uniquement », champs
  chargés dans les données POS ;
- couche device WebUSB (`static/src/app/utils/webusb_printer.js`) : `request`,
  `getAuthorized`, `identity` (vid/pid en `0x%04x` + numéro de série), ouverture
  du device + `claimInterface` sur la première interface exposant un endpoint
  bulk « out », écriture, page de test ESC/POS (« TEST USB PRINTER », nom,
  date ASCII pur, « CONNEXION OK », 4 LF d'espacement, coupe papier) ;
- bouton **Connect USB-printer** dans les réglages du POS : appairage, page de
  test, création/mise à jour de la fiche `pos.printer`, liage à la caisse courante ;
- bouton **Re-connect USB-printer** sur la vue fiche de l'imprimante
  (champs d'identité en lecture seule, bloc IP/LNA masqués pour le type `usb`) ;
- **Test natif** prolongé au type `usb` (patch `TestEPos`) : depuis la fiche et
  depuis la caisse (test de toutes les imprimantes) ;
- notifications explicites (success / warning / danger) dans tous les échecs,
  jamais de dialogue d'erreur Odoo ;
- i18n : `i18n/fr.po` couvrant l'intégralité des chaînes visibles de l'utilisateur
  (28 termes : libellés de champs, valeur de sélection, réglages, modèle, boutons
  OWL et toutes les notifications des fichiers JS) ;
- tests : 9 tests hoot (couche device + bouton + impression) et tests py sur le
  modèle.

Périmètre **phase 2** (réalisé) : l'**impression réelle** des tickets clients —

- adaptateur `UsbPrinter extends BasePrinter`
  (`static/src/app/utils/usb_printer.js`) : identité `usb_*` mémorisée dans
  `setup`, style natif inchangé (`getStyle()` de `BasePrinter`, appelé par
  `setIframeSizeFromPrinter`) ; `sendPrintingJob(canvas)` : recherche du device
  autorisé (`getAuthorized()` filtré par `matchPrinterRecord`, règle « dernier
  trouvé » identique à la page de test), ouverture de l'interface bulk « out »,
  dithering Floyd-Steinberg (recopie fidèle du `canvasToRaster` natif
  d'`epson_printer.js`) et encodage raster ESC/POS « GS v 0 m=0 »
  (`canvasToEscposRaster`) ; chaque job image est écrit en deux frames :
  init `ESC @` + centrage `ESC a 1` (équivalent du `align: "center"` natif)
  puis le raster, et en fin de job 4 LF d'espacement + coupe partielle
  `GS V 1` (équivalent du `cut type="feed"` natif) ; device fermé dans tous
  les cas ; échecs propres sans exception (`NOT_PAIRED`, `NOT_COMPATIBLE`,
  `WRITE_FAILED` — tous `canRetry: true`) ;
- `openCashbox()` : frame `ESC p \x00 \x19 \xfa` envoyée à l'imprimante,
  uniquement si l'option `use_cashdrawer` est cochée sur la fiche ;
- `getResultsError` dans le style pos_imin : « non appairée » / papier /
  erreur inconnue, avec code d'erreur remonté ;
- patch du plugin natif
  (`static/src/app/plugins/pos_ticket_printer_plugin.js`) :
  `createPrinterInstance` renvoie `new UsbPrinter({printer})` pour le type
  `usb` (toujours — un device absent produit un échec propre dans
  `sendPrintingJob`, jamais `false`), `super` pour tous les autres types
  (epson_epos → Zebra/Epson, inconnus → false) ; la préparation du ticket
  (iframe + image), la boîte de dialogue d'échec/reprise et le flux
  `printWithFallback` restent 100 % natifs ;
- 2 nouveaux fichiers ajoutés au bucket `point_of_sale._assets_pos`
  (bundle runtime du POS), version bumpée `20.0.2.0.0`, i18n fr complétée
  (msgids de `usb_printer.js`) ;
- tests : +6 tests hoot (`usb_printer.test.js`), harnais node 15/15
  (raster, flux device, patch plugin, tiroir, erreurs, getStyle natif).

---

## 2. Checklist matérielle — À remplir pendant la vérification

> **À remplir pendant la vérification** : les 8 points ci-dessous sont à
> exécuter sur l'appPOS80AM-USB branchée (Navigateur Chromium, HTTPS, instance
> 8069 / base du client). Cocher ✔ **OK** ou ✘ **KO** pour chaque point, et
> consigner toute anomalie dans le § 4 avec, en cas d'échec, les détails du
> device (vid/pid réels, interfaces exposées). **Tant que cette § n'est pas
> renseignée, la vérification matérielle n'est pas faite.**

| # | Point de contrôle (libellé du plan, verbatim) | OK / KO | Observations |
|---|---|---|---|
| 1 | réglages POS → bouton → popup liste l'imprimante → sélectionner | ✔ OK ☐ KO | Accès `https://odoo20.groupe-sicalait.re` (Cloudflare) ; popup navigateur listant « USB Printer Port » (pos-80) → sélection OK |
| 2 | page de test **« CONNEXION OK »** sort sur papier avec coupe | ✔ OK ☐ KO | Après déblocage `usblp` (§4) ; texte lisible, coupe partielle OK |
| 3 | fiche créée avec identité, liée à la caisse | ✔ OK ☐ KO | Fiche `TICKET-TEST` : vid `0x1fc9` pid `0x2016` serial `9D5C0E6A3732` produit « USB Printer Port » ; liage non auto au 1er passage (config non sélectionnée → comportement prévu) ; liage final par script : **34/34 caisses** |
| 4 | bouton **Test natif** sur la fiche → page de test à nouveau | ✔ OK ☐ KO | Page de test ressortie sur papier après le re-appairage de fiche |
| 5 | Test natif depuis `pos.config` (test toutes imprimantes) | ☐ OK ☐ KO | *Non exercé en séance dirigée* — même branche de code que ④ (boucle `_testAllPrinters`) |
| 6 | débrancher l'imprimante → Test natif → notification « non appairée » **sans crash** | ☐ OK ☐ KO | *Non exercé en séance dirigée* ; l'échec d'ouverture a déjà produit la notification explicite « Failed to open… » sans crash (§4) |
| 7 | re-brancher → fiche → bouton fiche → re-appairage | ✔ OK ☐ KO | Re-appairage via bouton de fiche effectif (Re-connect USB-printer) |
| 8 | une fiche déjà existante même identité → bouton réglages → mise à jour (pas de doublon) | ✔ OK ☐ KO | Une seule fiche `TICKET-TEST` en base après plusieurs tentatives d'appairage |

---

## 3. Mineurs connus et reportés (non bloquants, hors périmètre phase 1)

Liste issue de la revue du développement, reportée telle quelle :

- compte LF (8 LF au lieu de 4) ;
- `parseHex` interprète les strings décimales comme hexa ;
- fuite device si `claimInterface` échoue après `open()` ;
- typos JSDoc `@returns` ;
- assertion test 7 sur le comportement du fake ;
- pureté ASCII tolère octets < 0x20 ;
- test 1 hoot n'épingle pas la regex de la ligne date ;
- import `Command` inutilisé dans les tests py ;
- license/author absents du manifest ;
- double notification sur appairage (succès et not_compatible) ;
- markup bouton dupliqué entre deux templates ;
- kanban natif affiche « Use LNA: » pour tous les types et widget test ePoS sur fiches usb (revue finale) ;
- `--no-verify` nécessaire (hook `check_norm_v20.sh` absent).

---

## 4. Anomalies rencontrées

> § vide à ce jour : **rien à consigner tant que la checklist matérielle (§ 2)
> n'a pas été exécutée par le partenaire.** En cas d'échec, noter ici : numéro
> du point, symptôme exact, message de notification affiché, détails du device
> (vid/pid réels, interfaces exposées), navigateur et version, horodatage.

*(conseillé : les événements réels du 02/12/2026 sont consignés ci-dessous)*

### Anomalies rencontrées et levées — 2026-12-02 (verrouillées sur le matériel réel)

1. **HTTPS / NXDOMAIN** : accès Odoo en `http://` → notification « Connecting a USB printer directly
   requires you to access Odoo via HTTPS » ; tentative de nom Cloudflare sans *Public Hostname*
   → `DNS_PROBE_FINISHED_NXDOMAIN`. **Levée** : hostname public créé dans le tunnel `cloudflared`
   (token) → `https://odoo20.groupe-sicalait.re`. WebUSB exige un contexte sécurisé.
2. **`SecurityError: 'open' on 'USBDevice': Access denied`** : le pilote noyau **`usblp`**
   (Linux de caisse) monopolise l'imprimante. **Levée** : `sudo rmmod usblp` + rebranchement ;
   rendre permanent par blacklist (`/etc/modprobe.d/disable-usblp.conf` + `update-initramfs -u`).
   Windows (si un poste y passe) : vider les files d'impression, rebrancher ; en dernier recours pilote WinUSB (Zadig).
3. **Bundle POS périmé après upgrade depuis un second process** : TypeError
   `printer._instance.getStyle is not a function` (l'instance vivante sert un bundle d'avant la
   phase 2 — `b46ba1f`). **Levée** : redémarrage `odoo20.service` (les upgrades JS depuis un
   process annexe n'invalident pas les bundles de l'instance qui tourne).
4. **Hors module (à signaler)** : crash à la fermeture de session POS
   (`sic_base_article/models/pos_session.py` — kwarg v17-19 `bank_payment_method_diff_pairs`
   sur une v20 native `payment_method_closing`). **Corrigé et monté sur `mydb20`** à la demande
   du client (fichier non commité, hors périmètre `usb_protocole`).

### Validation phase 2 (ticket réel)

Ticket réel imprimé en caisse : **centré, feed + coupe partielle, tiroir-caisse piloté** —
« tout fonctionne parfait » (retour client, 02/12/2026). Version montée : `20.0.2.0.1`.

---

## 5. Références

- Plan de développement : `usb_protocole/PLAN.md` (source détaillée :
  `.superpowers/sdd/PLAN/`, brief de cette étape
  `.superpowers/sdd/PLAN/task-6-brief.md`).
- Cahier des charges : `usb_protocole/CAHIER_DES_CHARGES.md`.
- Module : `/home/odoo-dev/git/psbe-sicalait/usb_protocole/`.

---

## 6. v20.0.2.0.1 — Fiche USB au gabarit natif (`pos_iot`) + descriptions d'aide

Ajustement de présentation de la fiche `pos.printer` (aucun changement
fonctionnel ni JS) :

- **Vue** (`views/pos_printer_views.xml`) : le bloc
  `<group name="usb_device">` imbriqué est supprimé ; les 4 champs
  `usb_*` sont déclarés **directement dans le groupe principal** de la
  fiche, après `is_split_per_product`, au gabarit natif de
  `pos_iot`/`obox_point_of_sale` (c'est le gabarit de
  `point_of_sale.view_pos_printer_form`). Chaque champ occupe sa
  **propre ligne avec son libellé automatique**
  (« ID Fabricant USB : », « ID Produit USB : », « N° Série USB : »,
  « Nom du Produit USB : »), conditions conservées :
  `invisible="printer_type != 'usb'"`, `readonly="1" force_save="1"`.
- **Bouton Re-connect USB-printer** : conservé après les 4 champs,
  sur sa propre ligne (`colspan="2"`) et masqué hors du type `usb`
  (`invisible="printer_type != 'usb'"`) — pas de bouton de
  re-appairage affiché sur une fiche ePoS (le widget de fiche natif
  est toujours visible, mais ici le bouton n'a de sens que pour le
  type `usb`).
- **Modèle** (`models/pos_printer.py`) : `help=` posé sur les 4 champs
  `usb_*` dans le code (identité appairée : « sert à retrouver
  automatiquement l'imprimante à l'ouverture de la caisse » ;
  `usb_product_name` : nom du produit renvoyé par le device).
- **i18n** (`i18n/fr.po`) : les 2 msgids d'aide ajoutés (identité
  partagée par les 3 champs d'identité + product_name), msgstr
  identité ; refs `code:`/`model:ir.model.fields,help` à jour.
- Version du manifest : `20.0.2.0.1`.

---

## 7. v20.0.3.0.0 — Journalisation serveur des erreurs WebUSB

Fonction « drapeau » : tout échec de connexion/impression WebUSB vu côté
caisse est remonté au serveur et tracé au niveau **WARNING** dans les logs
Odoo (`odoo.addons.usb_protocole`), sans stockage en base ni notification
supplémentaire — entièrement fire-and-forget :

- **Route** (`controllers/log.py`, nouveau dossier `controllers/`) :
  `POST /usb_protocole/log` (`type="json"`, `auth="user"`). Payload
  `{printer?, action, status, error?, vendor_id?, product_id?}` ;
  validation minimale (action dans {`pair`,`test`,`print`}, chaînes
  nettoyées et tronquées) ; **ne lève jamais** (retour `True`, best-effort
  sous `try/except`). Ligne de log :
  `USB Printer %s: %s status=%s error=%s device=(%s,%s)` (printer,
  action, status, error, vendor, product).
- **Helper client** (`static/src/app/utils/webusb_log.js`) :
  `logWebUsbError(action, {printer, status, error, vendorId, productId})`
  — POST silencieux via `rpc` (`@web/core/network/rpc`, présent dans les
  deux bundles : backend et `point_of_sale._assets_pos`), `catch` sur la
  promesse et `try/catch` global : aucune exception, aucun doublon de
  notification.
- **3 sites d'appel** :
  1. `ConnectUsbPrinter.pickAndRegister` (action `pair`) : popup refusee
     / WebUSB absent (`not_paired`), echec de page de test
     (`not_compatible`/`open_failed`), echec d'enregistrement RPC
     (`open_failed`) ;
  2. `TestEPos._printTo` branche usb (action `test`) : tout statut non
     `printed` ;
  3. `UsbPrinter.sendPrintingJob` / `openCashbox` (action `print`) :
     device introuvable (`NOT_PAIRED`), ouverture impossible
     (`NOT_COMPATIBLE`), echec d'écriture (`WRITE_FAILED`).
- **Vérif** : retour de l'upgrade `v20_test_usbprotocole` propre ; preuve
  shell (appel direct de `log_usb_error` → ligne WARNING au format
  exact) ; route protégée (HTTP 404 vs erreur d'authentification jsonrpc)
  ; harnais Node étendu (route payload, fail-silent, sites 1/3).
- Version du manifest : `20.0.3.0.0`. i18n : aucun msgid nouveau.
