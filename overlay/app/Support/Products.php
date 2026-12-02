<?php

namespace App\Support;

class Products
{
    const FROM = ' FROM products p JOIN users u ON u.id = p.supplier_id JOIN categories c ON c.id = p.category_id JOIN inventory i ON i.product_id = p.id';

    public static function base(): string
    {
        return "SELECT p.id, p.name, p.description, p.price, p.unit, p.image_path, p.is_available, p.created_at,
          p.supplier_id, u.name AS supplier, c.id AS category_id, c.name AS category,
          i.quantity AS stock, i.low_stock_threshold AS threshold,
          CASE WHEN p.is_available = 0 THEN 'Unavailable' ELSE " . Stock::STATUS_SQL . " END AS status" . self::FROM;
    }

    public static function byId(int $id): ?array
    {
        return Sql::one(self::base() . ' WHERE p.id = ?', [$id]);
    }

    public static function list(array $f, int $limit, int $offset): array
    {
        $w = [];
        $p = [];
        if (!empty($f['supplierId'])) { $w[] = 'p.supplier_id = ?'; $p[] = (int) $f['supplierId']; }
        if (!empty($f['publicOnly'])) $w[] = "p.is_available = 1 AND u.status = 'Active'";
        if (!empty($f['q'])) { $w[] = '(p.name LIKE ? OR c.name LIKE ? OR u.name LIKE ?)'; $l = V::like((string) $f['q']); array_push($p, $l, $l, $l); }
        if (!empty($f['category'])) { $w[] = 'p.category_id = ?'; $p[] = (int) $f['category']; }
        $st = $f['status'] ?? '';
        if ($st === 'Unavailable') $w[] = 'p.is_available = 0';
        elseif (in_array($st, ['In Stock', 'Low Stock', 'Out of Stock'], true)) { $w[] = 'p.is_available = 1 AND ' . Stock::STATUS_SQL . ' = ?'; $p[] = $st; }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $total = (int) Sql::one('SELECT COUNT(*) c' . self::FROM . " $where", $p)['c'];
        $data = Sql::rows(self::base() . " $where ORDER BY p.created_at DESC, p.id DESC LIMIT $limit OFFSET $offset", $p);
        return [$data, $total];
    }

    public static function summary(?int $supplierId): array
    {
        $w = $supplierId ? 'WHERE p.supplier_id = ?' : '';
        $r = Sql::one("SELECT COUNT(*) total, COALESCE(SUM(p.is_available=1),0) available, COALESCE(SUM(p.is_available=0),0) unavailable,
          COALESCE(SUM(p.is_available=1 AND i.quantity>0 AND i.quantity<=i.low_stock_threshold),0) low
          FROM products p JOIN inventory i ON i.product_id=p.id $w", $supplierId ? [$supplierId] : []);
        return ['total' => (int) $r['total'], 'available' => (int) $r['available'], 'unavailable' => (int) $r['unavailable'], 'low' => (int) $r['low']];
    }
}
