# POS USB Printer (`usb_protocole`)

> Imprimer les tickets de caisse Odoo sur une **imprimante ticket USB**, directement depuis le
> navigateur, **sans IoT Box** et sans serveur d'impression.

| | |
|---|---|
| **Version d'Odoo** | 20.0 (Community ou Enterprise) |
| **Version du module** | 20.0.3.0.0 |
| **Dépendance** | `point_of_sale` uniquement |
| **Imprimantes testées** | POS-80 / appPOS80AM-USB (ESC/POS, 80 mm) |
| **Navigateurs** | Google Chrome, Microsoft Edge (ou tout navigateur Chromium) |
| **Licence** | LGPL-3 |

Ce guide s'adresse aux **débutant·e·s** : on part de zéro, une étape à la fois.
Comptez environ **20 minutes** pour l'installation, puis **5 minutes par poste de caisse**.

---

## Sommaire

1. [Comment ça marche ?](#1-comment-ça-marche-)
2. [Ce qu'il faut avant de commencer](#2-ce-quil-faut-avant-de-commencer)
3. [Installer le module dans Odoo](#3-installer-le-module-dans-odoo)
4. [Préparer le PC de la caisse](#4-préparer-le-pc-de-la-caisse) — *Windows : désinstaller le pilote puis installer WinUSB avec Zadig*
5. [Brancher l'imprimante à la caisse (appairage)](#5-brancher-limprimante-à-la-caisse-appairage)
6. [Imprimer et tester](#6-imprimer-et-tester)
7. [Dépannage](#7-dépannage)
8. [Mettre à jour ou désinstaller le module](#8-mettre-à-jour-ou-désinstaller-le-module)
9. [Questions fréquentes](#9-questions-fréquentes)
10. [Pour aller plus loin](#10-pour-aller-plus-loin)

---

## 1. Comment ça marche ?

Normalement, pour qu'Odoo imprime sur une imprimante USB, il faut une **IoT Box** (un petit boîtier
payant) ou une imprimante réseau. Ce module supprime ce besoin :

```
 ┌──────────────┐   Internet (HTTPS)  ┌────────────────────┐   câble USB   ┌─────────────┐
 │ Serveur Odoo │ ◄─────────────────► │ PC de la caisse    │ ────────────► │ Imprimante  │
 │ (module      │                     │ Chrome / Edge      │               │ ticket USB  │
 │  installé)   │                     │ (technologie       │               │             │
 └──────────────┘                     │  WebUSB)           │               └─────────────┘
                                      └────────────────────┘
```

- Le module ajoute un type d'imprimante **« USB »** dans Odoo.
- C'est le **navigateur** du PC de caisse qui parle à l'imprimante (technologie *WebUSB*).
- Le ticket est imprimé à la fin de chaque vente, papier coupé, tiroir-caisse ouvert si besoin.

> 💡 **À retenir** : l'imprimante doit être branchée **sur le PC qui affiche la caisse**, pas sur le
> serveur Odoo.

---

## 2. Ce qu'il faut avant de commencer

Cochez chaque ligne avant de passer à la suite :

- [ ] **Odoo 20** installé et accessible, avec l'application **Point de Vente** (`point_of_sale`).
- [ ] Un **accès administrateur** à Odoo (pour installer des applications).
- [ ] Un **accès au serveur** où tourne Odoo (pour copier le dossier du module), ou une personne qui peut le faire pour vous.
- [ ] Odoo est ouvert via une adresse en **`https://`** (cadenas 🔒 dans la barre d'adresse).
  *Le navigateur refuse l'USB sur une adresse en `http://` : c'est une règle de sécurité, pas un choix du module.*
  Exception : `http://localhost` fonctionne pour des essais sur la même machine.
- [ ] Le PC de caisse utilise **Chrome** ou **Edge** (Firefox et Safari ne gèrent pas WebUSB).
- [ ] Une **imprimante ticket USB compatible ESC/POS**, allumée, avec du papier.
- [ ] **PC de caisse sous Windows** : un compte administrateur Windows et l'application **Zadig 2.9**
  (pilote WinUSB, voir § 4). Elle est fournie avec le module :
  [`tools/zadig/zadig-2.9.exe`](tools/zadig/zadig-2.9.exe?raw=true).

---

## 3. Installer le module dans Odoo

### Étape 3.1 — Copier le dossier du module sur le serveur

Odoo cherche ses modules dans des dossiers listés dans son fichier de configuration, sur la ligne
`addons_path`. Il faut y déposer le dossier `usb_protocole`.

1. Repérez le fichier de configuration d'Odoo (souvent `/etc/odoo/odoo.conf` ou un fichier `*.conf`
   à côté de votre installation) et ouvrez-le :

   ```bash
   sudo nano /etc/odoo/odoo.conf
   ```

2. Trouvez la ligne `addons_path`. Elle ressemble à ceci :

   ```ini
   addons_path = /opt/odoo/odoo/addons,/opt/odoo/custom-addons
   ```

3. Copiez le dossier **`usb_protocole`** (le dossier entier, pas seulement son contenu) dans **l'un**
   de ces dossiers, par exemple le dossier de modules personnalisés :

   ```bash
   sudo cp -r usb_protocole /opt/odoo/custom-addons/
   ```

   Vous pouvez aussi cloner le dépôt Git directement dans ce dossier.

4. Donnez les droits de lecture à l'utilisateur système d'Odoo (souvent `odoo`) :

   ```bash
   sudo chown -R odoo:odoo /opt/odoo/custom-addons/usb_protocole
   ```

> ✅ **Vérification** : le chemin `…/custom-addons/usb_protocole/__manifest__.py` doit exister.
> Si vous avez `…/custom-addons/usb_protocole/usb_protocole/__manifest__.py` (un dossier de trop),
> remontez le dossier d'un niveau.

### Étape 3.2 — Redémarrer Odoo

Odoo ne voit les nouveaux modules qu'après un redémarrage :

```bash
sudo systemctl restart odoo        # adaptez le nom du service (ex. odoo20)
```

*(Si vous lancez Odoo à la main avec `./odoo-bin`, arrêtez-le avec `Ctrl+C` puis relancez-le.)*

### Étape 3.3 — Activer le mode développeur

1. Dans Odoo, allez dans **Paramètres** (Settings).
2. Tout en bas de la page, cliquez sur **Activer le mode développeur**.

*Astuce : vous pouvez aussi ajouter `?debug=1` à l'adresse, juste après `/odoo`.*

### Étape 3.4 — Mettre à jour la liste des applications

1. Ouvrez l'application **Applications** (Apps).
2. Dans le menu du haut, cliquez sur **Mettre à jour la liste des applications**.
3. Confirmez avec **Mettre à jour**.

### Étape 3.5 — Installer le module

1. Toujours dans **Applications**, effacez le filtre « Applications » dans la barre de recherche.
2. Tapez **`POS USB Printer`** (ou `usb_protocole`).
3. Cliquez sur **Activer** (Install).

> ✅ **Vérification** : allez dans **Point de Vente → Configuration → Paramètres**. Dans le bloc
> **Périphériques connectés**, une rubrique **USB Printer** avec un bouton **Connect USB-printer**
> doit apparaître.

---

## 4. Préparer le PC de la caisse

### Windows — étape obligatoire

Sous Windows, quand on branche une imprimante, Windows installe **son propre pilote d'impression**
et garde l'imprimante pour lui. Le navigateur ne peut alors **ni la voir ni l'ouvrir** (fenêtre vide
ou message *« Access denied »*).

La procédure se fait en **2 temps**, **une seule fois par PC de caisse** :

1. **D'abord**, désinstaller le pilote d'imprimante de Windows ;
2. **Ensuite**, installer le pilote **WinUSB** avec l'application gratuite **Zadig** : c'est ce pilote
   qui permet à Chrome / Edge de « voir » l'imprimante.

> ⚠️ **À savoir avant de commencer** : après cette opération, l'imprimante ticket ne sera plus
> utilisable par les autres logiciels Windows (Word, Bloc-notes, logiciel du fabricant…). Elle sera
> **réservée à Odoo** dans le navigateur. C'est le fonctionnement normal. Pour revenir en arrière,
> voir [Revenir au pilote Windows](#revenir-au-pilote-windows-si-besoin).
>
> Il faut un **compte administrateur Windows** pour toute cette procédure.

#### 4.1 — Désinstaller le pilote d'imprimante Windows (à faire en premier)

Imprimante **branchée et allumée** :

**a) Supprimer l'imprimante de la liste Windows**

1. Ouvrez **Paramètres** (touche `Windows` + `I`).
2. Allez dans :
   - Windows 11 : **Bluetooth et appareils → Imprimantes et scanners** ;
   - Windows 10 : **Périphériques → Imprimantes et scanners**.
3. Cliquez sur votre imprimante ticket (`POS-80`, `POS58`, `USB Printer`, `Generic / Text Only`…) puis sur
   **Supprimer** et confirmez.

**b) Supprimer le pilote lui-même**

1. Appuyez sur `Windows` + `R`, tapez `printui /s /t2` et validez : la fenêtre
   **Propriétés du serveur d'impression** s'ouvre sur l'onglet **Pilotes**.
2. Sélectionnez le pilote de l'imprimante ticket (le nom du fabricant ou du modèle).
3. Cliquez sur **Supprimer…**, choisissez **Supprimer le pilote et le package de pilotes**, puis **OK**.

   *Si Windows répond que le pilote est « en cours d'utilisation », redémarrez le PC et recommencez.*

**c) Désinstaller le logiciel du fabricant (s'il y en a un)**

**Paramètres → Applications → Applications installées** : désinstallez tout logiciel fourni avec
l'imprimante (ex. « POS Printer Driver », « Printer Tool »…).

**d) Désinstaller l'appareil dans le Gestionnaire de périphériques**

1. Clic droit sur le bouton **Démarrer** → **Gestionnaire de périphériques**.
2. Cherchez l'imprimante dans l'une de ces catégories :
   **Imprimantes**, **Files d'attente à l'impression**, ou **Contrôleurs de bus USB → Prise en charge d'impression USB**.
3. Clic droit dessus → **Désinstaller l'appareil**.
4. **Cochez** la case **« Tenter de supprimer le pilote de ce périphérique »** (si elle est proposée),
   puis **Désinstaller**.
5. **Débranchez** le câble USB de l'imprimante, attendez 5 secondes, **rebranchez-le**.

> ✅ **Vérification** : l'imprimante ne doit plus apparaître dans **Imprimantes et scanners**.
> Si Windows la réinstalle tout seul au rebranchement, ce n'est pas grave : Zadig va remplacer son
> pilote à l'étape suivante.

#### 4.2 — Installer le pilote WinUSB avec Zadig

**Zadig** est une petite application gratuite et reconnue qui change le pilote d'un appareil USB.
Elle ne s'installe pas : on la télécharge et on la lance.

1. **Récupérer** Zadig (version recommandée : **2.9**). Il est **fourni avec ce module**, dans le
   dossier [`tools/zadig/`](tools/zadig/) :

   👉 **[Télécharger zadig-2.9.exe](tools/zadig/zadig-2.9.exe?raw=true)** (≈ 5 Mo)

   *Sur GitHub, vous pouvez aussi ouvrir le fichier `tools/zadig/zadig-2.9.exe`, puis cliquer sur le bouton
   **Download raw file** (icône ⬇).*
   *Pour vérifier que le fichier n'a pas été modifié, comparez son empreinte SHA-256 avec celle
   indiquée dans [`tools/zadig/README.md`](tools/zadig/README.md).*

   Autre source, l'original publié par le développeur de Zadig (dépôt `pbatard/libwdi`, version v1.5.1) :

   ```
   https://github.com/pbatard/libwdi/releases/download/v1.5.1/zadig-2.9.exe
   ```

   *Si aucun de ces liens ne fonctionne, prenez la dernière version sur le site officiel :
   <https://zadig.akeo.ie>. Ne téléchargez jamais Zadig depuis un autre site.*
2. **Lancer** `zadig-2.9.exe` (dossier **Téléchargements**) et accepter la demande d'autorisation administrateur.
   *(Si Zadig propose de rechercher des mises à jour, vous pouvez répondre « Non ».)*
3. Dans le menu **Options**, cochez **List All Devices** (Lister tous les appareils).
4. Dans la **liste déroulante** principale, choisissez votre imprimante ticket. Son nom ressemble à
   `USB Printer Port`, `POS-80`, `POS58`, `USB Printing Support` ou parfois juste `Unknown Device`.

   > 🔎 **Comment être sûr de choisir le bon appareil ?** Regardez la case **USB ID** : elle doit
   > correspondre à votre imprimante (exemple pour la POS-80 testée : `1FC9` `2016`). En cas de doute,
   > débranchez l'imprimante : l'appareil qui disparaît de la liste est le bon. Ne choisissez **jamais**
   > votre clavier, souris, lecteur code-barres ou écran tactile.
   >
   > Si l'imprimante apparaît plusieurs fois avec `(Interface 0)`, `(Interface 1)`…, choisissez celle
   > dont le nom évoque l'impression (*Printer*), sinon `Interface 0`.

5. À droite de la flèche verte, sélectionnez le pilote **WinUSB** (avec les petites flèches ▲▼ si
   besoin).
6. Cliquez sur le grand bouton **Replace Driver** (ou **Install Driver**).
7. Patientez (jusqu'à quelques minutes) jusqu'au message
   **« The driver was installed successfully »**. Fermez Zadig.
8. **Débranchez puis rebranchez** l'imprimante.

#### 4.3 — Vérifier que le navigateur voit l'imprimante

1. **Fermez complètement** Chrome / Edge (toutes les fenêtres), puis rouvrez-le.
2. Dans la barre d'adresse, tapez :
   - Chrome : `chrome://usb-internals` ;
   - Edge : `edge://usb-internals`.
3. Ouvrez l'onglet **Devices** : votre imprimante doit apparaître dans la liste
   (même ID fabricant / produit que dans Zadig).

> ✅ C'est prêt : passez à l'[appairage](#5-brancher-limprimante-à-la-caisse-appairage).
> Lors de l'appairage, l'imprimante apparaîtra dans la fenêtre du navigateur.

#### Revenir au pilote Windows (si besoin)

Pour rendre l'imprimante à Windows (et la retirer d'Odoo) :

1. **Gestionnaire de périphériques** → catégorie **Universal Serial Bus devices** (Périphériques USB) →
   clic droit sur l'imprimante → **Désinstaller l'appareil** → cochez
   **« Tenter de supprimer le pilote de ce périphérique »** → **Désinstaller**.
2. Débranchez / rebranchez l'imprimante : Windows réinstalle son pilote d'origine (ou réinstallez le
   pilote du fabricant).

### Linux (Ubuntu, Debian…) — étape obligatoire

Sous Linux, le système « s'empare » automatiquement des imprimantes USB (pilote `usblp`), ce qui
empêche le navigateur de les utiliser. Il faut désactiver ce pilote **une fois pour toutes** :

```bash
# 1. Libérer l'imprimante tout de suite
sudo rmmod usblp

# 2. Empêcher le pilote de revenir au prochain démarrage
echo 'blacklist usblp' | sudo tee /etc/modprobe.d/disable-usblp.conf
sudo update-initramfs -u
```

Puis **débranchez et rebranchez** l'imprimante.

> 💡 Pour vérifier que le PC « voit » l'imprimante : `lsusb` doit afficher une ligne contenant son
> identifiant (exemple : `ID 1fc9:2016 … USB Printer Port`).

---

## 5. Brancher l'imprimante à la caisse (appairage)

L'appairage se fait **une seule fois par PC de caisse** : chaque navigateur retient sa propre
autorisation.

### Étape 5.1 — Ouvrir les réglages de la caisse

1. Sur le **PC de la caisse** (celui où l'imprimante est branchée), ouvrez Odoo en `https://`.
2. Allez dans **Point de Vente → Configuration → Paramètres**.
3. En haut, sélectionnez la **caisse** (Point de Vente) concernée.

### Étape 5.2 — Appairer l'imprimante

1. Dans le bloc **Périphériques connectés**, rubrique **USB Printer**, cliquez sur
   **Connect USB-printer**.
2. Une fenêtre du **navigateur** s'ouvre et liste les appareils USB.
3. Sélectionnez votre imprimante (nom du type `POS-80`, `USB Printer Port`, `appPOS80…`), puis
   cliquez sur **Connexion**.
4. ✅ Résultat attendu :
   - une notification verte apparaît à l'écran ;
   - **une page de test sort de l'imprimante** : `TEST USB PRINTER` … `CONNEXION OK`, puis le papier
     est coupé.

Le module crée automatiquement une **fiche imprimante** de type **USB** (ou met à jour la fiche
existante : pas de doublon si vous recommencez).

### Étape 5.3 — Lier l'imprimante à la caisse

Si la caisse était déjà enregistrée, l'imprimante y est liée automatiquement. Sinon, ou pour
vérifier :

1. Toujours dans les réglages, rubrique **Imprimante ticket** (Receipt Printers) :
   **activez la case à cocher** — le champ **Imprimantes** apparaît alors.
2. Ajoutez la fiche de votre imprimante.
3. Cliquez sur **Enregistrer**.

> 💡 Plusieurs caisses peuvent utiliser la même imprimante : refaites les étapes 5.2 et 5.3 sur
> chaque PC / pour chaque caisse.

---

## 6. Imprimer et tester

### Premier ticket

1. Ouvrez une session de caisse, faites une vente et validez le paiement.
2. Le ticket sort **automatiquement** : texte centré, quelques lignes blanches, découpe partielle.
3. Si un **tiroir-caisse** est branché sur l'imprimante et que l'option **Link Cashdrawer** est cochée
   sur la fiche imprimante, il s'ouvre à l'impression.

### Tester l'imprimante à tout moment

- **Depuis la fiche imprimante** (Point de Vente → Configuration → Imprimantes → votre imprimante) :
  bouton **Test**.
- **Depuis les réglages de la caisse** : bouton **Test** → teste toutes les imprimantes de la caisse.

### La fiche imprimante

Elle contient le nom, le type **USB**, le format de papier (**Standard 80 mm** conseillé, ou 58 mm)
et 4 champs remplis automatiquement à l'appairage (ID Fabricant, ID Produit, N° Série, Nom du produit).
Ces champs permettent au navigateur de **retrouver l'imprimante tout seul** à chaque ouverture de la
caisse. Ne les modifiez pas : pour changer d'imprimante, utilisez le bouton **Re-connect USB-printer**
de la fiche.

> ⚠️ Une imprimante de type USB ne peut servir **que comme imprimante de tickets** (pas comme
> imprimante de commandes cuisine).

---

## 7. Dépannage

| Ce que vous voyez | Pourquoi | Que faire |
|---|---|---|
| *« Connecting a USB printer directly requires you to access Odoo via HTTPS »* | Odoo est ouvert en `http://` | Ouvrir Odoo avec l'adresse en `https://` (voir votre administrateur) |
| Le bouton **Connect USB-printer** n'apparaît pas | Module non installé, ou navigateur non compatible | Vérifier l'installation (§ 3.5), utiliser Chrome ou Edge, vider le cache (`Ctrl+Maj+R`) |
| La fenêtre du navigateur est **vide** | Imprimante éteinte / débranchée, ou prise par le pilote du système | Vérifier câble et alimentation, rebrancher. **Windows** : désinstaller le pilote Windows puis installer WinUSB avec Zadig (§ 4.1 et 4.2), et vérifier avec `chrome://usb-internals` (§ 4.3). **Linux** : voir § 4 Linux |
| *« Failed to open the USB printer — Access denied »* | Le pilote du système garde l'imprimante pour lui | **Windows** : refaire § 4.1 puis § 4.2 (Zadig → WinUSB) ; vérifier dans Zadig que le pilote affiché pour l'imprimante est bien **WinUSB**. **Linux** : appliquer le § 4 Linux |
| L'imprimante n'apparaît pas dans Zadig | L'option « List All Devices » n'est pas cochée, ou câble / port défectueux | Menu **Options → List All Devices** ; essayer un autre port USB (de préférence directement sur le PC, pas sur un hub) |
| Windows réinstalle son pilote tout seul après Zadig | Mise à jour automatique des pilotes Windows | Relancer Zadig → WinUSB ; si cela se répète, désactiver le téléchargement automatique des pilotes : **Panneau de configuration → Système → Paramètres système avancés → Matériel → Paramètres d'installation de périphériques → Non** |
| Après Zadig, l'imprimante n'imprime plus depuis Word / un autre logiciel | Normal : elle est réservée au navigateur (WinUSB) | Voir [Revenir au pilote Windows](#revenir-au-pilote-windows-si-besoin) si vous en avez besoin ailleurs |
| *« imprimante non appairée »* au moment d'imprimer | Imprimante débranchée, ou ce PC n'a jamais été appairé | Rebrancher, puis refaire l'étape 5.2 sur ce PC |
| Rien ne sort, aucun message | Papier vide, capot ouvert | Vérifier le papier et le capot, faire un **Test** depuis la fiche |
| Erreur JavaScript juste après une mise à jour du module (ex. *getStyle is not a function*) | Le navigateur ou le serveur sert une ancienne version des fichiers | Redémarrer le service Odoo puis recharger la page avec `Ctrl+Maj+R` |

### Où voir les erreurs côté serveur ?

Chaque échec d'appairage, de test ou d'impression est enregistré dans les **logs d'Odoo**
(niveau WARNING), sous la forme :

```
WARNING ... odoo.addons.usb_protocole: USB Printer <nom>: print status=WRITE_FAILED error=... device=(0x1fc9,0x2016)
```

Pour les afficher :

```bash
sudo journalctl -u odoo -f | grep "USB Printer"     # adaptez le nom du service
# ou, si Odoo écrit dans un fichier :
grep "USB Printer" /var/log/odoo/odoo-server.log
```

Transmettez ces lignes au support avec l'ID Fabricant / ID Produit de la fiche imprimante.

---

## 8. Mettre à jour ou désinstaller le module

### Mise à jour (nouvelle version du code)

1. Remplacez le dossier `usb_protocole` sur le serveur par la nouvelle version (ou `git pull`).
2. Redémarrez Odoo **en demandant la mise à jour du module** :

   ```bash
   sudo systemctl stop odoo
   sudo -u odoo /chemin/vers/odoo-bin -c /etc/odoo/odoo.conf -d NOM_DE_LA_BASE -u usb_protocole --stop-after-init
   sudo systemctl start odoo
   ```

   *Ou, plus simplement : **Applications** → chercher `POS USB Printer` → menu `⋮` → **Mettre à jour**.*
3. Sur les PC de caisse, rechargez la page avec `Ctrl+Maj+R`.

> ⚠️ Si la mise à jour est lancée par un **second processus** (commande ci-dessus alors que le service
> tourne encore), **redémarrez ensuite le service Odoo** : sinon l'instance en cours continue de servir
> les anciens fichiers JavaScript.

### Désinstallation

**Applications** → chercher `POS USB Printer` → menu `⋮` → **Désinstaller**.
Les fiches imprimantes de type USB repassent sur le type par défaut ; les champs USB sont supprimés.

---

## 9. Questions fréquentes

**Faut-il une IoT Box ?**
Non, c'est tout l'intérêt du module.

**Faut-il refaire l'appairage à chaque ouverture de caisse ?**
Non. Le navigateur garde l'autorisation. À refaire seulement si vous changez de PC, de navigateur,
de profil navigateur, si vous effacez les données du site, ou si vous changez d'imprimante.

**J'ai deux imprimantes identiques sur le même PC ?**
Elles sont distinguées par leur numéro de série. Sans numéro de série, le module utilise la dernière
autorisée.

**Papier 58 mm au lieu de 80 mm ?**
Choisissez **Standard 58 mm** dans le format de papier de la fiche imprimante.

**« Link Cashdrawer » coché sans tiroir branché ?**
Aucun effet : l'ordre d'ouverture est envoyé, mais il n'y a rien à ouvrir.

**Le module fonctionne-t-il sur tablette ?**
Sur Android avec Chrome, WebUSB est disponible (câble OTG nécessaire). Sur iPad/iPhone, non (Safari
ne gère pas WebUSB).

---

## 10. Pour aller plus loin

| Document | Contenu |
|---|---|
| [`doc/TUTORIEL.md`](doc/TUTORIEL.md) / [`doc/TUTORIEL.pdf`](doc/TUTORIEL.pdf) | Tutoriel utilisateur imprimable pour les caissier·ère·s |
| [`doc/README.md`](doc/README.md) | Fiche technique (architecture, choix techniques, limites connues) |
| [`CAHIER_DES_CHARGES.md`](CAHIER_DES_CHARGES.md) | Besoin initial |
| [`PLAN.md`](PLAN.md) | Plan de développement |
| [`COMPTE_RENDU.md`](COMPTE_RENDU.md) | Vérifications sur matériel réel et historique des versions |
| [`tools/zadig/`](tools/zadig/) | Zadig 2.9 (pilote WinUSB pour les PC de caisse Windows) : fichier, empreinte SHA-256, licence |

### Lancer les tests (développeurs)

```bash
./odoo-bin -c /etc/odoo/odoo.conf -d BASE_DE_TEST -i usb_protocole --test-tags /usb_protocole --stop-after-init
```

Les tests JavaScript (hoot) se trouvent dans `static/tests/` et s'exécutent avec le lanceur de tests
web d'Odoo (navigateur Chrome headless requis).

---

*Auteur : Jcwad — Sicalait · Licence LGPL-3*
