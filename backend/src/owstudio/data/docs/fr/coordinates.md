---
title: Importer les coordonnées
section: Parcs éoliens
order: 50
summary: Coller ou importer des positions d'éoliennes (degrés, UTM ou EPSG) et vérifier l'aperçu avant de les ajouter.
related: getting-started, namelists, results
---

**Parcs éoliens > Ajouter des éoliennes > Coordonnées** : coller les lignes d'une feuille de calcul, les taper, ou ouvrir un fichier. Le **système** dit ce que sont les deux nombres :

- **Détecter tout seul** : latitude et longitude, dans l'ordre lu dans le titre des colonnes ou, sans titre, celui qui place les points le plus près du domaine ;
- **Latitude, longitude** ou **Longitude, latitude** : l'ordre est imposé ;
- **UTM** : est et nord en mètres, avec le fuseau ;
- **Autre (code)** : tout autre système projeté, par son code EPSG.

Un shapefile sans son fichier `.prj` demande de choisir le système. Contrôler l'aperçu avant d'ajouter ou de remplacer : nombre d'éoliennes, positions et type. Une ligne qui n'est pas une position est marquée en rouge et n'est pas ajoutée.

Référence officielle : [WRF User Guide](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/) · [WPS](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/wps.html) · [WRF Physics](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/physics.html).

