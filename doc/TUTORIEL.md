# Tutoriel — Brancher une imprimante ticket USB à la caisse Odoo (module « POS USB Printer »)

*Pour les non-développeurs·ses. Temps estimé : 10 minutes par poste de caisse, une seule fois.*

---

## 1. Ce que fait ce module (en une phrase)

Il permet de **brancher une imprimante ticket USB** (type POS-80 / appPOS80AM-USB)
**directement sur le navigateur de la caisse**, sans boîte IoT, sans câble réseau :
le ticket de vente sort du papier dès la fin de la vente.

---

## 2. Avant de commencer — les 4 prérequis

| # | Prérequis | Comment vérifier |
|---|-----------|------------------|
| 1 | L'imprimante est **branchée en USB sur le PC de la caisse** (celui affichant Odoo), allumée, avec du papier | Le voyant de l'imprimante est fixe (souvent vert) |
| 2 | Vous ouvrez Odoo dans un navigateur **Chrome ou Edge** (pas Firefox/Safari) | Barre d'adresse, en haut |
| 3 | Vous ouvrez Odoo via un lien **`https://…`** (exemple : `https://odoo20.groupe-sicalait.re`) | `https://` au début de l'adresse + le cadenas 🔒 |
| 4 | Le navigateur est sur le **même PC** que l'imprimante | C'est le PC de la caisse |

> ⚠️ Si vous voyez le message *« Connecting a USB printer directly requires you to access Odoo via HTTPS »* :
> votre adresse ne commence pas par `https://`. Utilisez l'adresse du tableau ci-dessus, ou demandez
> à l'assistance (c'est un réglage de sécurité du navigateur, pas un problème d'imprimante).

---

## 3. Brancher l'imprimante au poste de caisse (appairage)

L'appairage se fait **une fois par poste de caisse** (chaque navigateur se souvient de sa propre imprimante).

### Étape 1 — Ouvrir les réglages de la caisse
1. Menu **Point de vente** → **Configuration** → **Paramètres** (Settings).
2. Ouvrez (ou créez) la fiche de la caisse concernée.

### Étape 2 — Appairer
1. Dans le bloc **Périphériques connectés / Connected Devices**, cherchez la rubrique **USB Printer**.
   À sa droite se trouve le bouton **Connect USB-printer** (ou « Connecter imprimante USB »).
2. Cliquez : le **navigateur** affiche une fenêtre listant les appareils USB de la machine.
3. Choisissez **votre imprimante** (nom du type `POS-80`, `USB Printer Port`, `appPOS80…`) → **Connect**.
4. ✅ Deux confirmations :
   - une notification verte à l'écran (« imprimante enregistrée / test envoyé ») ;
   - **une page de test sort du papier** : `TEST USB PRINTER / CONNEXION OK`, suivi d'une **coupe partielle** du papier.

> Si une fiche « TICKET-TEST » existe déjà (test), le bouton la **met à jour** au lieu d'en créer
> une copie — les fiches ne se dupliquent pas.

### Étape 3 — Lier l'imprimante à la caisse
1. Toujours dans les réglages de la caisse, rubrique **Receipt Printers (« imprimante ticket »)** :
   **cochez d'abord l'interrupteur** — c'est seulement après qu'on voit le champ **Printers**.
2. Cliquez le champ et ajoutez la fiche de votre imprimante (par ex. `TICKET-TEST`).
3. **Enregistrez** les réglages.

*(Astuce : si l'interrupteur est déjà coché et le champ caché, élargissez la fenêtre du navigateur.)*

---

## 4. Imprimer le premier vrai ticket

1. Ouvrez la caisse (session), faites une vente, validez.
2. **Le ticket sort du papier automatiquement** :
   textes **centrés**, quelques lignes de blanc, **découpe partielle** (on arrache en tirant).
   Si un **tiroir-caisse** est branché sur l'imprimante, il s'ouvre à l'impression —
   c'est le réglage **Link Cashdrawer** coché sur la fiche de l'imprimante.

---

## 5. Tester l'imprimante à tout moment (page « Connexion OK »)

- **Fiche imprimante** (Point de vente → Configuration → Imprimantes) : bouton **Test** en haut à droite.
- **Réglages de la caisse** : bouton **Test** (rappelé « Test All ») → teste **toutes** les imprimantes
  de cette caisse, les USB et les autres.
- Résultats attendus :
  - ✅ papier : page « TEST USB PRINTER / CONNEXION OK » + coupe ;
  - 💡 notifications explicites à l'écran si l'imprimante n'est pas branchée (voir dépannage).

---

## 6. Dépannage — les 5 cas rencontrés

| Symptôme à l'écran | Cause | Solution |
|---|---|---|
| « Connecting a USB printer directly requires HTTPS » | on ouvre Odoo en `http://` | utiliser l'adresse `https://odoo20.groupe-sicalait.re` |
| Popup vide / aucune imprimante listée | device pas branché ou pilote système déjà attaché | 1) vérifier le câble + rebrancher ; 2) sur un poste Linux : libérer l'imprimante (voir ci-dessous) |
| **« Failed to open the USB printer — Access denied »** | le pilote système monopolise l'imprimante | **Linux** : `sudo rmmod usblp` puis rebrancher l'imprimante et réessayer (rendu permanent : `echo 'blacklist usblp' \| sudo tee /etc/modprobe.d/disable-usblp.conf && sudo update-initramfs -u`). **Windows** : débrancher/rebrancher + supprimer les impressions en attente ; en dernier recours contacter l'assistance (pilote WinUSB) |
| Message « imprimante non appairée » au moment d'imprimer | l'imprimante a été débranchée, ou la caisse utilisée n'a pas d'autorisation navigateur | refaire l'« Étape 2 » sur ce poste (bouton Connect USB-printer) |
| Rien ne sort mais pas de message d'erreur | papier absent ou coupe bloquée | vérifier papier, capot, et que la coupure manuelle fonctionne |

> Sur un poste **Linux**, la commande `lsusb | grep -i pos` permet à l'assistance de vérifier
> que la machine « voit » l'imprimante (elle affiche son identifiant, ex. `1fc9:2016`).

---

## 7. Questions fréquentes

**Où est stockée la fiche de l'imprimante ?**
Point de vente → Configuration → Imprimantes. Elle contient : le nom, le type `USB`, le format de papier
(Standard 80 mm conseillé), et 4 champs lecture seule remplis par l'appairage
(ID Fabricant, ID Produit, N° Série, Nom produit) — ce sont eux qui permettent au navigateur
de retrouver l'imprimante toute seule à la prochaine ouverture de la caisse (pas besoin de refaire l'appairage
tant que l'autorisation navigateur existe).

**Plusieurs caisses peuvent-elles partager une imprimante ?**
Oui, chacune doit faire son propre appairage (Étape 2), et l'imprimante doit figurer dans les
« Receipt Printers » de chaque caisse (Étape 3).

**J'ai coché « Link Cashdrawer » mais pas de tiroir branché ?**
Sans effet : l'ordre d'ouverture s'envoie, il n'y a simplement rien à ouvrir.

**Timeout 15 000, c'est quoi ?**
Le seuil d'attente avant de déclarer l'imprimante absente (15 secondes). Laisser tel quel.

**Papier 58 mm au lieu de 80 mm ?**
Mettre « Standard 58 mm » sur la fiche de l'imprimante ; la largeur du ticket s'adapte.

---

## 8. Généalogie rapide (pour l'assistance)

- Module : **POS USB Printer** (`usb_protocole`), Odoo 20, version installée visible dans *Apps*.
- Fiches : `usb_protocole/doc/` (ce dossier), `usb_protocole/CAHIER_DES_CHARGES.md`, `usb_protocole/COMPTE_RENDU.md` (vérifications matérielles), `usb_protocole/PLAN.md`.
- En cas de blocage non couvert ici : contacter l'assistance informatique avec l'identifiant
  USB de l'imprimante (ID Fabricant / ID Produit visibles sur sa fiche) et le message d'erreur exact.
