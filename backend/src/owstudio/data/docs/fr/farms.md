---
title: Parcs
section: Parcs éoliens
order: 50
summary: Créer des parcs, y placer des éoliennes et activer ou désactiver chacun pour le calcul.
related: turbines, coordinates, fitch, mav, results
---

Chaque parc a un identifiant stable, un nom et une liste d'éoliennes. Désactiver un parc conserve son implantation mais retire son action dans le calcul. Sans paramétrisation des parcs, aucune éolienne n'agit sur WRF.

Dans **Carte**, la liste du panneau choisit le parc ; trois onglets en dessous :

- **Éoliennes** : leur nombre, leur puissance, **Simulé**, et les deux façons d'en ajouter :
  **Ajouter des éoliennes** (coordonnées, fichier ou grille) et **Placer au clic** (un clic sur
  la carte, une éolienne).
- **Parc** : le nom, l'identifiant, le symbole et sa couleur. Sans effet sur les positions ni sur
  le calcul.
- **Notes** : des lignes libres (exploitant, année…).

Sur toutes les cartes, chaque éolienne porte le symbole et la couleur de son parc ; la légende les
nomme. Le nom du parc s'affiche au-dessus quand la carte est assez proche. De plus près, les
éoliennes se dressent en 3D, à la taille de leur type (un type sans tableau prend celle de
l'éolienne de WRF). Le clic droit glissé tourne et incline la carte.

## Ajouter des éoliennes

**Coordonnées** : coller les lignes d'une feuille de calcul (nom, latitude, longitude, type), les
taper, ou ouvrir un fichier (CSV, texte, KML, GeoJSON, Shapefile). Voir
[Importer les coordonnées](doc:coordinates).

**Grille**, de deux façons :

- **Autour d'un centre** : des rangées autour d'un point tapé ou cliqué sur la carte.
- **Dans un contour** : un contour lu dans un fichier (KML, GeoJSON, Shapefile), rempli
  d'éoliennes, avec une **marge au bord**.

Réglages de la grille : l'espacement **dans la rangée** et **entre les rangées**, l'**orientation**
(sens horaire depuis l'est), les rangées **alignées** ou **décalées**. L'aperçu montre en gris les
éoliennes déjà là, et les nouvelles avec le symbole du parc. **Ajouter** garde celles du parc ;
**Remplacer** les remplace. Les coordonnées restent modifiables dans la table.

Pour mesurer les pertes dues aux sillages, comparer des calculs avec les mêmes données, dates et domaines. Une étude multi-parcs prévoit les sous-ensembles nécessaires : trois parcs donnent huit combinaisons, dont le calcul sans éoliennes. La production d'un parc seul, sa production avec un voisin et sa production avec tous les voisins permettent des comparaisons distinctes ; les effets ne s'additionnent pas toujours.

Référence officielle : [WRF User Guide](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/) · [WPS](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/wps.html) · [WRF Physics](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/physics.html).

