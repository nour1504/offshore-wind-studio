---
title: Profils de calcul locaux
section: Calcul
order: 50
summary: Utiliser WRF/WPS sous Windows avec WSL dédié ou directement sous Linux.
related: engine-install, export, storage
---

Le logiciel vise Linux : un PC Linux, un cluster, ou un serveur Linux ouvert dans un navigateur. Sous Windows, le moteur tourne dans une WSL, gardée pour l'instant. **Calcul** montre le moteur WRF/WPS de l'ordinateur qui exécute le logiciel :

- **Linux** : dans un dossier de cet ordinateur ;
- **WSL** : dans la distribution `OffshoreWindStudio-WRF`, utilisateur `owstudio`.

**Installer** installe le moteur et le configure après sa vérification. **Utiliser un moteur
existant** demande le dossier d'un moteur déjà installé. La vue 3D y lit la géographie (WPS_GEOG).

## Dossiers

Les chemins du profil sont des chemins Linux. WRF, WPS et WPS_GEOG désignent les exécutables
et la géographie. Un dossier parent est accepté : **Vérifier** et les scripts utilisent le bon
sous-dossier et l'indiquent. Le dossier des données d'entrée (GFS, ERA5) est commun à tous les
calculs. Les scripts y téléchargent les données et ungrib les y lit. Il doit être accessible en
écriture.

Un chemin changé ici passe aussi dans **Fichiers WRF** et dans le nettoyage de **Stockage**.
L'inverse non : un chemin changé à la main dans Fichiers WRF ne vaut que pour ces fichiers.

Un moteur installé avant la version 0.6.2 garde ses données dans le moteur (`<moteur>/input`).
**Calcul** l'affiche (« Dans le moteur (avant 0.6.2) ») : **Déplacer vers …** les met dans le
dossier partagé à côté du moteur, sans rien télécharger de nouveau.
Les dossiers locaux de l'application se règlent séparément dans **Paramètres**.

## Moteur

**Réinstaller** recompile WRF et WPS dans leur dossier ; **Supprimer** retire le moteur en gardant
la géographie, les données d'entrée et les calculs. Voir
[Installer le moteur](doc:engine-install).

**Vérifier** contrôle les exécutables et les chemins, sans simulation.

Pour préparer des fichiers et scripts à exécuter ailleurs : [Exporter un calcul](doc:export).
