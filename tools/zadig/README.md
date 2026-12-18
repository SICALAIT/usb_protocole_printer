# Zadig 2.9 — pilote WinUSB pour Windows

Copie de **Zadig**, l'application qui installe le pilote **WinUSB** sur l'imprimante ticket, pour que
Chrome / Edge puissent l'utiliser (voir § 4 du [README principal](../../README.md)).

| | |
|---|---|
| **Fichier** | [`zadig-2.9.exe`](zadig-2.9.exe?raw=true) |
| **Version** | 2.9 (build 2.9.788) — publication libwdi v1.5.1 |
| **Taille** | 5 334 088 octets |
| **SHA-256** | `4ecaa95df3da3621486a043aef8b3050b8bafe7c901402871e816229ef82039b` |
| **Source d'origine** | <https://github.com/pbatard/libwdi/releases/download/v1.5.1/zadig-2.9.exe> |
| **Site officiel** | <https://zadig.akeo.ie> |
| **Auteur** | Pete Batard / Akeo Consulting |
| **Licence** | GNU GPL v3 — code source : <https://github.com/pbatard/libwdi> |

## Vérifier le fichier après téléchargement (facultatif)

Dans **PowerShell**, depuis le dossier où se trouve le fichier :

```powershell
Get-FileHash .\zadig-2.9.exe -Algorithm SHA256
```

Le résultat doit être exactement l'empreinte SHA-256 du tableau ci-dessus. S'il est différent, ne
lancez pas le fichier : téléchargez-le de nouveau depuis le site officiel.

> Zadig n'est pas développé par l'auteur de ce module : il est fourni ici tel quel, sans
> modification, pour faciliter l'installation. Il n'est utilisé que sur les PC de caisse Windows ;
> Odoo ne l'utilise pas.
