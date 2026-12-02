<?php

namespace App\Support;

class Orders
{
    const STATUSES = ['Pending', 'Confirmed', 'Processing', 'Ready for Distribution', 'In Transit', 'Delivered', 'Cancelled'];
    /** In Transit / Delivered are set by the distribution module, not through the orders API. */
    const FLOW = [
        'Pending' => ['Confirmed', 'Cancelled'],
        'Confirmed' => ['Processing', 'Cancelled'],
        'Processing' => ['Ready for Distribution', 'Cancelled'],
        'Ready for Distribution' => ['Cancelled'],
    ];
    const FROM = ' FROM orders o JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.supplier_id
      LEFT JOIN distributions d ON d.order_id = o.id LEFT JOIN users dist ON dist.id = d.distributor_id';
    const COLS = 'o.id, o.reference, o.status, o.total_amount, o.delivery_address, o.notes, o.created_at, o.updated_at, o.delivered_at,
      o.buyer_id, b.name AS buyer, o.supplier_id, s.name AS supplier,
      d.id AS distribution_id, d.reference AS distribution_ref, d.status AS distribution_status, d.distributor_id, dist.name AS distributor';

    /** [sql, params] limiting orders to what this role may see */
    public static function scope(array $user): array
    {
        switch ($user['role']) {
            case Roles::ADMIN: return ['1=1', []];
            case Roles::SUPPLIER: return ['o.supplier_id = ?', [$user['id']]];
            case Roles::BUYER: return ['o.buyer_id = ?', [$user['id']]];
            case Roles::DISTRIBUTOR: return ["((o.status = 'Ready for Distribution' AND d.id IS NULL) OR d.distributor_id = ?)", [$user['id']]];
            default: return ['1=0', []];
        }
    }

    public static function list(array $user, array $q, int $limit, int $offset): array
    {
        [$ssql, $sp] = self::scope($user);
        $w = [$ssql];
        $p = $sp;
        if (!empty($q['q'])) { $w[] = '(o.reference LIKE ? OR b.name LIKE ? OR s.name LIKE ?)'; $l = V::like((string) $q['q']); array_push($p, $l, $l, $l); }
        if (in_array($q['status'] ?? '', self::STATUSES, true)) { $w[] = 'o.status = ?'; $p[] = $q['status']; }
        if (V::isDate($q['from'] ?? null)) { $w[] = 'DATE(o.created_at) >= ?'; $p[] = $q['from']; }
        if (V::isDate($q['to'] ?? null)) { $w[] = 'DATE(o.created_at) <= ?'; $p[] = $q['to']; }
        if ($user['role'] === Roles::ADMIN && (int) ($q['supplier'] ?? 0)) { $w[] = 'o.supplier_id = ?'; $p[] = (int) $q['supplier']; }
        $where = 'WHERE ' . implode(' AND ', $w);
        $total = (int) Sql::one('SELECT COUNT(*) c' . self::FROM . " $where", $p)['c'];
        $data = Sql::rows('SELECT ' . self::COLS . self::FROM . " $where ORDER BY o.created_at DESC, o.id DESC LIMIT $limit OFFSET $offset", $p);
        $sum = Sql::rows('SELECT o.status, COUNT(*) c' . self::FROM . " WHERE $ssql GROUP BY o.status", $sp);
        $summary = [];
        foreach ($sum as $s) $summary[$s['status']] = (int) $s['c'];
        return [$data, $total, $summary];
    }

    public static function detail(array $user, int $id): ?array
    {
        [$ssql, $sp] = self::scope($user);
        $o = Sql::one('SELECT ' . self::COLS . self::FROM . " WHERE o.id = ? AND $ssql", array_merge([$id], $sp));
        if (!$o) return null;
        $o['items'] = Sql::rows('SELECT id, product_id, product_name, unit, unit_price, quantity, subtotal FROM order_items WHERE order_id = ? ORDER BY id', [$id]);
        $o['history'] = Sql::rows('SELECT h.status, h.note, h.created_at, u.name AS user FROM order_status_history h LEFT JOIN users u ON u.id = h.user_id WHERE h.order_id = ? ORDER BY h.id', [$id]);
        if ($o['distribution_id']) {
            $o['tracking'] = Sql::rows('SELECT t.status, t.note, t.created_at, u.name AS user FROM distribution_tracking t LEFT JOIN users u ON u.id = t.user_id WHERE t.distribution_id = ? ORDER BY t.id', [$o['distribution_id']]);
        }
        return $o;
    }

    public static function addHistory(int $orderId, string $status, ?string $note, ?int $userId): void
    {
        Sql::run('INSERT INTO order_status_history (order_id,status,note,user_id) VALUES (?,?,?,?)', [$orderId, $status, $note, $userId]);
    }

    /**
     * Moves an order to a new status (call inside DB::transaction) and keeps inventory in sync:
     *  Confirmed -> deducts stock (409 if short, nothing changes); Cancelled -> restores deducted stock.
     * $internal lets the distribution module set In Transit / Delivered / Cancelled(return).
     */
    public static function transition(int $orderId, string $target, ?int $userId, ?string $note, bool $internal = false): void
    {
        $o = Sql::one('SELECT id, reference, status, stock_deducted FROM orders WHERE id = ? FOR UPDATE', [$orderId]);
        if (!$o) throw new ApiException(404, 'Order not found.');
        if (!$internal && !in_array($target, self::FLOW[$o['status']] ?? [], true)) {
            throw new ApiException(409, 'An order that is “' . $o['status'] . '” cannot be changed to “' . $target . '”.');
        }
        $items = Sql::rows('SELECT product_id, quantity FROM order_items WHERE order_id = ? ORDER BY product_id', [$orderId]);
        if ($target === 'Confirmed' && !$o['stock_deducted']) {
            foreach ($items as $it) Stock::applyChange((int) $it['product_id'], -(float) $it['quantity'], 'order_deduct', $o['reference'], 'Order confirmed', $userId);
            Sql::run('UPDATE orders SET stock_deducted = 1 WHERE id = ?', [$orderId]);
        }
        if ($target === 'Cancelled' && $o['stock_deducted']) {
            foreach ($items as $it) Stock::applyChange((int) $it['product_id'], (float) $it['quantity'], 'order_restore', $o['reference'], 'Order cancelled / returned', $userId);
            Sql::run('UPDATE orders SET stock_deducted = 0 WHERE id = ?', [$orderId]);
        }
        Sql::run("UPDATE orders SET status = ?, delivered_at = IF(? = 'Delivered', NOW(), NULL) WHERE id = ?", [$target, $target, $orderId]);
        self::addHistory($orderId, $target, $note, $userId);
    }
}
