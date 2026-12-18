# POS USB Printer (`usb_protocole`) — fiche technique

**Odoo 20 · version 20.0.2.0.1 · dependance unique : `point_of_sale` · 100 % natif (aucune source core touchée).**

Imprimante ticket USB (target : POS-80 / appPOS80AM-USB, ESC/POS) pilotée en **WebUSB** depuis le
navigateur de la caisse (HTTPS requis), sans IoT Box. Gabarit Odoo strict : modèle à la `pos_imin`,
couche device + bouton de réglages à la `iot_webserial`, flux de ticket réel sur `BasePrinter` +
`PosTicketPrinterPlugin`.

## Fonctionnalités livrées

| Phase | Contenu | État |
|---|---|---|
| 1 | Bouton **Connect USB-printer** (réglages POS) : popup navigateur `{filters: []}`, trame de reconnaissance en écriture seule, fiche `pos.printer` créée/**mise à jour** (dédup vid/pid/serial), liage à la caisse si sauvegardée | ✅ validé matériel |
| 1 | `printer_type = 'usb'` (receipt only, contrainte py) + identité persistée (vid/pid/serial/produit, hexa `0x%04x`) chargée dans les données POS | ✅ |
| 1 | Patch du **Test natif** (`TestEPos`) : page « TEST USB PRINTER / CONNEXION OK » (init + texte ASCII + coupe `GS V 1`) pour type usb, `super` sinon ; test global `pos.config` inclus | ✅ |
| 1 | Fiche imprimante au **gabarit natif pos_iot** : champs usb un par ligne, libellés auto, aides grises, widget « Re-connect » invisible hors usb ; kanban masque « Use LNA » sur usb | ✅ |
| 2 | **Impression réelle des tickets** : `UsbPrinter extends BasePrinter`, reçu rendu canvas → **raster ESC/POS `GS v 0 m=0`** (Floyd-Steinberg recopié du natif), centré `ESC a 1`, feed + **coupe partielle**, `openCashbox` (`ESC p`) si `use_cashdrawer`, erreurs propres (`NOT_PAIRED`/`WRITE_FAILED`, always-an-instance — plus de `getStyle is not a function`) | ✅ validé matériel (02/12/2026 : centré, feed, coupe) |
| — | i18n `fr` (34 entrées), `COMPTE_RENDU.md` remplissable, tutoriel `doc/TUTORIEL.md` | ✅ |

## Architecture (fichiers)

```
usb_protocole/
├── models/pos_printer.py                  # selection_add 'usb', 4 champs identité (help), contrainte receipt, _load_pos_data_fields +
├── views/pos_printer_views.xml            # fiche (pos_iot), kanban LNA, réglages POS (setting 'USB Printer')
├── static/src/app/utils/webusb_printer.js # couche device : request/getAuthorized/composeTestPage/matchPrinterRecord/printTestPage (2 passes classe 7, close propre)
├── static/src/app/utils/usb_printer.js    # adaptateur BasePrinter : canvasToEscposRaster, sendPrintingJob (header+centrage+raster / footer feed+cut), openCashbox, getResultsError
├── static/src/app/plugins/pos_ticket_printer_plugin.js # patch createPrinterInstance (usb → UsbPrinter, jamais false)
├── static/src/backend/connect_usb_printer/ # widgets réglages (ConnectUsbPrinter) + fiche (form)
├── static/src/backend/test_usb_printer/   # patch TestEPos
├── static/tests/                          # hoot miroirs + faux device
├── i18n/fr.po · doc/ · CAHIER_DES_CHARGES.md · PLAN.md · COMPTE_RENDU.md
```

Assets : `static/src/**` → `web.assets_backend` ; `usb_printer.js`+`pos_ticket_printer_plugin.js`+`webusb_printer.js` → `point_of_sale._assets_pos` ; tests → `web.assets_unit_tests`.

## Points de réglage / comportements

- **Popup sans filtre** (`requestDevice({filters: []})`) : certaines appPOS exposent leur interface en classe vendor 0xFF — un filtre classe-printer les rendrait invisibles ; la détection ESC/POS (endpoint bulk out, priorité interface classe 7, repli sur toute interface bulk) se fait **après** sélection.
- **Dernier device autorisé** si deux imprimantes identiques (vid/pid/serial) sont autorisées (notification d'ambiguïté).
- **Appairage par navigateur** : chaque poste de caisse doit son coup de popup ; la fiche mémorise l'identité (retrouver automatique via `getDevices()` tant que l'autorisation existe).
- **Réglages → liage** : si la caisse des réglages est sauvegardée, la fiche est ajoutée automatiquement à `receipt_printer_ids` ; sinon notification d'invitation au liage manuel.

## Limites connues (documentées, non bloquantes)

- Tests hoot présents mais non exécutés par le runner sur ce host (pas de Chrome headless) — couverts par harnais node en miroir + validation matérielle.
- Pas de lecture de status imprimerie (phase 1 écriture seule) : la branche papier « EPTR_REC_EMPTY » est du code mort tant qu'aucun status-back n'existe.
- 2 imprimantes identiques vid/pid **sans serial** sont indistinguables (dernier device pris).
- Duplicata Floyd-Steinberg (~55 lignes) tant que le natif n'exporte pas son `canvasToRaster`.
- Notifications doubles possibles à l'appairage (succès + générique) — cosmétique, héritée du brief.

## Conditions d'environnement retenues (importante au déploiement)

1. **HTTPS obligatoire** (WebUSB) — via tunnel Cloudflare (`cloudflared`, token) déjà en place pour `odoo20.groupe-sicalait.re`.
2. **Linux de caisse** : le pilote noyau `usblp` monopolise l'imprimante → `rmmod usblp` + blacklist persistante (voir tutorial §6).
3. Après un `-u usb_protocole` lancé d'un second process, **redémarrer `odoo20.service`** pour reconstruire les bundles JS de l'instance vivante (le signal d'upgrade n'invalide pas ses bundles).
4. Commits branch `staging-sicalait-v20`, préfixe `[NOUV]`, `--no-verify` (hook pre-commit orphelin `tools/check_norm_v20.sh` — condition repo préexistante).

## Historique vérifications matérielles

Résultats détaillés et répétables : `COMPTE_RENDU.md` (checklist 8 points + phase 2). Dernier état : **tous les points validés par le client** (page de test, test natif fiche/config, débranchement propre, re-appairage sans doublon, ticket réel centré/coupé, tiroir).
