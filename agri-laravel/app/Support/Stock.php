<?php

namespace App\Support;

class Stock
{
    const STATUS_SQL = "CASE WHEN i.quantity <= 0 THEN 'Out of Stock' WHEN i.quantity <= i.low_stock_threshold THEN 'Low Stock' ELSE 'In Stock' END";

    /**
     * Atomically change stock. MUST be called inside DB::transaction(). Locks the inventory row, refuses to go
     * negative, and writes an inventory_transactions record. $delta > 0 adds, < 0 deducts.
     */
    public static function applyChange(int $productId, float $delta, string $type, ?string $reference = null, ?string $note = null, ?int $userId = null): float
    {
        $inv = Sql::one('SELECT i.quantity, p.name FROM inventory i JOIN products p ON p.id = i.product_id WHERE i.product_id = ? FOR UPDATE', [$productId]);
        if (!$inv) throw new ApiException(404, 'Inventory record not found.');
        $after = round((float) $inv['quantity'] + $delta, 2);
        if ($after < 0) throw new ApiException(409, 'Insufficient stock for “' . $inv['name'] . '”: only ' . Num::fmt($inv['quantity']) . ' available.');
        Sql::run('UPDATE inventory SET quantity = ? WHERE product_id = ?', [$after, $productId]);
        Sql::run('INSERT INTO inventory_transactions (product_id,type,quantity_change,quantity_after,reference,note,user_id) VALUES (?,?,?,?,?,?,?)',
            [$productId, $type, $delta, $after, $reference, $note, $userId]);
        return $after;
    }

    public static function summary(?int $supplierId): array
    {
        $w = $supplierId ? 'WHERE p.supplier_id = ?' : '';
        $rows = Sql::rows('SELECT ' . self::STATUS_SQL . " AS status, COUNT(*) c FROM inventory i JOIN products p ON p.id = i.product_id $w GROUP BY status", $supplierId ? [$supplierId] : []);
        $s = ['In Stock' => 0, 'Low Stock' => 0, 'Out of Stock' => 0];
        foreach ($rows as $r) $s[$r['status']] = (int) $r['c'];
        return $s;
    }
}
