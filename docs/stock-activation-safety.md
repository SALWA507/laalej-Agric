# Activation sécurisée Stock — règles et garde-fous

## Périmètre

Ce document couvre la préparation à l’activation des migrations Stock sur `laalej_agricole`. Aucune migration ne doit être exécutée sur la base réelle avant validation métier et validation sur copie/restauration.

## Bases de données

| Base | Rôle | État au 2026-12-07 |
|---|---|---|
| `laalej_agricole` | Base réelle | 32 tables, aucune table Stock, 9 produits / 192 unités, 40 enregistrements dans `migrations`, 10 migrations en attente. Aucune migration Stock exécutée. |
| `laalej_agricole_test` | Base de test | 47 migrations, 7 tables Stock, colonne `stock_balances.valued_quantity` présente. Utilisée pour les tests. |
| `laalej_agricole_restore_check` | Base temporaire de validation | Créée, restaurée et supprimée le 2026-12-07 après contrôles. Ne doit pas être conservée. |

## Corrections apportées

### 1. Garde du backfill

- `backend/database/migrations/2026_11_30_134531_backfill_stock_from_existing_data.php`
- Avant : le backfill sautait si `stock_balances` **ou** `stock_movements` contenait des lignes.
- Après :
  - si une seule des deux tables contient des lignes : exception `état partiel détecté` ;
  - si les deux contiennent des lignes : le backfill est considéré comme déjà appliqué ;
  - si les deux sont vides : le backfill s’exécute.

### 2. Conflit CAS/MEK

- `ensureWarehouse()` détecte désormais un conflit sur le code `CAS` ou `MEK` avant insertion/mise à jour.
- Comportement : exception explicite, aucune mutation ambiguë.

### 3. Suppression de produit avec historique de stock

- `backend/app/Http/Controllers/Api/ProductController.php`
- La suppression est refusée proprement (`422`) si le produit a des `stock_movements`, `stock_balances`, `stock_adjustments` ou `supplier_reception_items`.
- Les ajustements et réceptions sont protégés même si leurs mouvements ont été nettoyés manuellement.
- Aucun `products.stock` ni historique n’est supprimé.

### 4. Rollback du backfill

- Le `down()` du backfill **refuse** de s’exécuter si un mouvement live existe (`order:`, `pos_sale:`, `stock_adjustment:`, `reception_item:`, ou clé nulle).
- Il préserve donc les mouvements réels en interrompant le rollback avant toute suppression.
- Si aucun mouvement live n’existe, il supprime les mouvements `backfill:%` et les soldes associés, puis le backfill peut être rejoué proprement.
- Les tables Stock sont supprimées par les migrations de schéma en rollback complet, ce qui est le scénario attendu sur copie/restauration. Sur base réelle, aucun rollback destructif ne doit être exécuté ; une restauration éventuelle relève d’une procédure validée séparément.

### 5. Retours physiques d’une commande

- Le passage `payment_status -> refunded` est **financier uniquement** : il ne restitue plus le stock automatiquement.
- Nouvelle route admin : `POST /api/admin/orders/{order}/returns`.
- Payload attendu :
  - `items` : lignes `{ order_item_id, quantity }` ;
  - `idempotency_key` : clé d’idempotence obligatoire ;
  - `notes` : optionnel.
- Chaque ligne retournée incrémente `order_items.returned_quantity` et crée un mouvement `order_return` avec la clé `order_return:{order_id}:{order_item_id}:{idempotency_key}`.
- Une quantité ne peut dépasser le restant retournable (`quantity - returned_quantity`).
- Une annulation restitue uniquement le restant non déjà retourné, puis marque les lignes comme entièrement retournées.
- Un remboursement après annulation ne modifie pas le stock ; un retour après remboursement reste possible et explicite.

### 6. Annulation et retours d’une vente POS

- `PATCH /api/admin/pos-sales/{posSale}/cancel` marque la vente `cancelled` sans restitution automatique du stock.
- L’annulation peut recevoir les quantités réellement retournées :
  - `items` : lignes `{ pos_sale_item_id, quantity }` ;
  - `idempotency_key` : obligatoire si des lignes sont fournies.
- Chaque quantité retournée incrémente `pos_sale_items.returned_quantity` et crée un mouvement `pos_sale_cancellation` avec la clé `pos_sale_cancellation:{pos_sale_id}:{pos_sale_item_id}:{idempotency_key}`.
- Nouvelle route admin pour les retours après annulation : `POST /api/admin/pos-sales/{posSale}/returns`.
  - Mouvement associé : `pos_sale_return` ;
  - Clé : `pos_sale_return:{pos_sale_id}:{pos_sale_item_id}:{idempotency_key}`.
- Les retours sont refusés sur une vente non annulée et ne peuvent dépasser le restant retournable.
- Un second appel avec la même clé renvoie `replayed=true` sans nouveau mouvement ni nouvelle restitution.
- Le `payment_status` POS n’est pas modifié par ces routes ; l’annulation et les retours sont tracés par le statut de vente, `returned_quantity` et les mouvements de stock.

### 7. Valorisation PUMP et `valued_quantity`

- Nouvelle migration : `backend/database/migrations/2026_12_07_000000_add_valued_quantity_to_stock_balances_table.php`.
- Colonne ajoutée : `stock_balances.valued_quantity` (`unsignedInteger`, défaut `0`), toujours comprise entre `0` et `quantity`.
- Les soldes historiques issus du backfill restent non valorisés : `average_cost = NULL` et `valued_quantity = 0`.
- `StockMovement::recordIn()` :
  - avec `unit_cost` : `valued_quantity` augmente de la quantité reçue et le PUMP est pondéré **uniquement sur les quantités valorisées** ;
  - sans `unit_cost` : seule `quantity` augmente, le PUMP et `valued_quantity` restent inchangés.
- `StockMovement::recordOut()` : consomme d’abord la part valorisée (`valued_quantity = max(0, valued_quantity - quantity)`), puis remet `average_cost` à `NULL` si `valued_quantity` atteint `0`.
- `StockMovement::recordTransfer()` : ne transfère que `min(valued_quantity_source, quantité)` et propage le PUMP source vers le solde destination, pondéré par les quantités valorisées.
- `AdminStockController` :
  - `purchase_value = SUM(valued_quantity * average_cost)` ;
  - `sale_value = SUM(quantity * price)` (stock physique) ;
  - ajout de `valued_sale_value = SUM(valued_quantity * price)`, `valued_units = SUM(valued_quantity)` et `unvalued_units = SUM(quantity - valued_quantity)` ;
  - `marge_projetee = valued_sale_value - purchase_value` ;
  - chaque ligne produit expose `valued_quantity`, `unvalued_quantity` et `valued_sale_value`.
- Frontend `AdminStock.jsx` : la valeur d’achat et la marge projetée utilisent les quantités valorisées, les unités non valorisées sont affichées, et le déballage des paginators des réceptions/ajustements est corrigé.

## Règles métier documentées

### Commandes `failed`

- **Historique conservé**.
- Une commande est déstockée à la création, même si le paiement est `failed`, car c’est le comportement historique existant.
- Un `payment_status = failed` ne restitue pas le stock automatiquement.
- La restitution de stock se fait uniquement lors du passage de la commande à `cancelled`, pour le restant non déjà retourné physiquement.

### Commandes `refunded`

- **Aucune restitution automatique** : le remboursement est un statut financier.
- Le stock n’est modifié que par un retour physique explicite via `POST /api/admin/orders/{order}/returns`.
- L’idempotence est garantie par ligne et par clé : `order_return:{order_id}:{order_item_id}:{idempotency_key}`.
- Une annulation restitue le restant, et un remboursement après annulation ne recrée aucun mouvement.
- Le backfill historique reste inchangé : les commandes déjà remboursées avant activation ne sont pas rejouées par ce flux.

### Ventes POS `cancelled`

- **Aucune restitution automatique** : l’annulation `PATCH /api/admin/pos-sales/{posSale}/cancel` ne restitue que les quantités explicitement fournies.
- Les retours peuvent être saisis pendant l’annulation (`pos_sale_cancellation`) ou après annulation via `POST /api/admin/pos-sales/{posSale}/returns` (`pos_sale_return`).
- Chaque retour incrémente `returned_quantity` et est idempotent par clé.
- Le backfill compte toujours les lignes POS historiques comme sorties ; seuls les retours explicites sont restitués.

### Retours partiels

- Les colonnes `order_items.returned_quantity` et `pos_sale_items.returned_quantity` suivent les quantités déjà retournées.
- Le restant retournable est `quantity - returned_quantity`.
- Toute quantité supérieure au restant est refusée (`422`).
- Les retours partiels ne modifient ni le statut de paiement ni le statut de vente POS au-delà de l’annulation demandée.

## Stratégie de rollback

- **Ne jamais exécuter de rollback, `migrate:fresh`, `db:wipe` ou `DROP` sur `laalej_agricole` sans procédure de restauration validée séparément.**
- Toujours tester un rollback sur une copie ou une base temporaire, jamais sur la base réelle.
- Ne pas utiliser `migrate:rollback --step=1` pour le batch Stock : le `down()` du backfill refuse de s’exécuter si des mouvements live existent, et le schéma doit être rollback en cohérence avec les tables dépendantes.
- En cas d’incident réel, arrêter les écritures applicatives et faire valider un plan de restauration exceptionnel avant toute commande destructive. Ne pas improviser de `DROP DATABASE`, de `CREATE DATABASE` ou d’import direct dans `laalej_agricole`.

## Runbook activation réelle — à exécuter uniquement après validation explicite

Depuis `C:\Users\pc\Desktop\laalej-agricole\backend` :

```powershell
# 0. Contrôler la sauvegarde et son empreinte
Get-FileHash -LiteralPath "C:\Users\pc\LaalejBackups\laalej_agricole\laalej_agricole_20261207_112733.sql" -Algorithm SHA256

# 1. Préflight lecture seule
php artisan migrate:status

# 2. Bloquer les écritures applicatives pendant l’activation
php artisan down --retry=60

# 3. Activer les 10 migrations en attente (7 tables Stock, backfill, returned_quantity, valued_quantity)
php artisan migrate --force --no-interaction

# 4. Vérifier immédiatement avant de remettre en ligne
php artisan migrate:status

# 5. Remettre l’application en ligne
php artisan up
```

Vérifications SQL attendues après l’étape 3 :

```sql
SELECT COUNT(*) AS migrations FROM migrations; -- attendu : 50
SELECT COUNT(*) AS products, COALESCE(SUM(stock), 0) AS units FROM products; -- attendu : 9 / 192
SELECT COUNT(*) AS balances, COALESCE(SUM(quantity), 0) AS balance_units FROM stock_balances; -- attendu : 9 / 192
SELECT COUNT(*) AS movements FROM stock_movements; -- attendu : 24
SELECT movement_type, direction, COUNT(*) AS nb, SUM(quantity) AS units
FROM stock_movements
GROUP BY movement_type, direction
ORDER BY movement_type, direction;
-- attendu : opening_inventory/in 9,209 ; order/out 9,10 ; pos_sale/out 6,7
SELECT COUNT(*) AS unvalued_balances
FROM stock_balances
WHERE average_cost IS NULL AND valued_quantity = 0; -- attendu : 9
SELECT COALESCE(SUM(valued_quantity), 0) AS valued_units FROM stock_balances; -- attendu : 0
SELECT COUNT(*) AS mismatches
FROM products p
LEFT JOIN stock_balances b ON b.product_id = p.id
WHERE b.id IS NULL OR b.quantity <> p.stock; -- attendu : 0
```

En cas d’échec après le début de l’activation :

- Arrêter immédiatement les écritures applicatives (`php artisan down`).
- Ne pas lancer `migrate:fresh`, `db:wipe`, un rollback complet ou un `DROP` sur `laalej_agricole`.
- Ne pas recréer `laalej_agricole` et ne pas y importer directement la sauvegarde à partir de ce document.
- Ne pas supprimer les tables Stock, les soldes ou les mouvements tant que l’incident n’a pas été analysé.
- Toute restauration réelle est exceptionnelle : elle exige une sauvegarde vérifiée, une procédure validée séparément, une validation préalable sur une base temporaire indépendante et une autorisation explicite.
- Préparer un nouveau plan d’intervention et le faire valider avant toute commande destructive.

> **Avertissement** : les anciennes instructions de type `DROP DATABASE`, `CREATE DATABASE` ou import direct dans `laalej_agricole` sont interdites et ont été retirées de ce document. Elles ne doivent jamais être exécutées.

## Vérification de sécurité du 2026-12-07

### Sauvegarde de référence

- Fichier : `C:\Users\pc\LaalejBackups\laalej_agricole\laalej_agricole_20261207_112733.sql`.
- Existence : confirmée.
- Taille : 152 755 octets.
- SHA-256 : `5E1CC32BA713F8444C2837AB95BD9BFE843A5FF6662D5C0861A287B97559FBF8`.
- Fichier non modifié pendant la vérification.

### État de la base réelle `laalej_agricole`

- 40 enregistrements dans la table `migrations`.
- 47 fichiers de migration présents : 37 fichiers appliqués (chacun avec un enregistrement) + 10 fichiers en attente.
- 10 migrations en attente, dont `2026_12_07_000000_add_valued_quantity_to_stock_balances_table.php`.
- 3 enregistrements sans fichier de migration correspondant (`2026_10_30_153014_create_cart_items_table`, `2026_10_30_153027_create_favorites_table`, `2026_10_30_160712_add_discount_percentage_to_products_table`) : 40 enregistrements = 37 appliqués + 3 orphelins. Anomalie historique antérieure au module Stock.
- Tables de base : 32.
- Tables Stock : **aucune** (`stock_balances`, `stock_movements`, `stock_adjustments`, `warehouses`, `locations`, `supplier_receptions`, `supplier_reception_items` absentes).
- Produits : 9 ; unités : 192.
- Aucune migration, aucune écriture et aucun changement de données réelles effectués.
- Le rapport du 2026-12-02 indiquait 9 migrations en attente ; l’écart de +1 correspond uniquement à l’ajout de la migration `valued_quantity`, sans exécution réelle.

### État de la base de test `laalej_agricole_test`

- Base existante.
- Migrations enregistrées : 47 (tous les fichiers, y compris la migration `valued_quantity`).
- Tables Stock présentes : 7.
- Colonne `stock_balances.valued_quantity` : présente.
- Tests exécutés uniquement sur cette base, avec `DB_CONNECTION=mysql` et `DB_DATABASE=laalej_agricole_test`.
- Résultats : suite complète **49 tests, 380 assertions, 0 échec** ; `AdminStockTest` 39 tests / 332 assertions ; `AdminPosSaleTest` 8 tests / 46 assertions.
- Les tests PUMP couvrent : stock historique non survalorisé par la première réception, consommation de la part valorisée en sortie, transfert limité à la quantité valorisée.

### Test de restauration dans `laalej_agricole_restore_check`

- Exécuté le 2026-12-07 avec autorisation explicite.
- SHA-256 de la sauvegarde revérifié avant import : `5E1CC32BA713F8444C2837AB95BD9BFE843A5FF6662D5C0861A287B97559FBF8` (correspond).
- Base absente avant création ; créée en `utf8mb4` / `utf8mb4_general_ci`, importée puis supprimée après validation.
- Import : code de sortie 0, aucune erreur.
- Définition du dump contrôlée avant import : aucun `CREATE DATABASE` ni `USE`, aucun risque de cibler une autre base.
- Contrôles après import : 32 tables, 0 vue, 9 produits, 192 unités, 40 migrations, 30 clés étrangères.
- `mysqlcheck --check` : 32/32 tables OK.
- Contrôle des orphelins de clés étrangères : 30/30 contraintes vérifiées, 0 violation.
- Nombre de lignes identique pour les 32 tables ; sommes de contrôle identiques pour 31/32 tables.
- Seul écart : `personal_access_tokens` id 49, `last_used_at`/`updated_at` à `11:03:58` dans la sauvegarde contre `11:42:44` dans la base réelle. L’écart est postérieur à la sauvegarde (activité applicative), le jeton et les autres champs sont identiques ; la restauration est fidèle au dump.
- Base temporaire supprimée ; vérification finale : `laalej_agricole_restore_check` absente.
- `laalej_agricole` et `laalej_agricole_test` n’ont pas été modifiées par ce test (lecture seule).

