<?php

namespace App\Http\Controllers;

use App\Support\ApiException;
use App\Support\Responds;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\Stock;
use App\Support\V;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    use Responds;

    /** [conditions, params] for an optional from/to date range on $col */
    private function range(array $q, string $col): array
    {
        $w = [];
        $p = [];
        if (V::isDate($q['from'] ?? null)) { $w[] = "DATE($col) >= ?"; $p[] = $q['from']; }
        if (V::isDate($q['to'] ?? null)) { $w[] = "DATE($col) <= ?"; $p[] = $q['to']; }
        return [$w, $p];
    }

    /** [sql, params] limiting orders to the signed-in role */
    private function orderScope(array $u): array
    {
        if ($u['role'] === Roles::SUPPLIER) return ['o.supplier_id = ?', [$u['id']]];
        if ($u['role'] === Roles::DISTRIBUTOR) return ['o.id IN (SELECT order_id FROM distributions WHERE distributor_id = ?)', [$u['id']]];
        return ['1=1', []];
    }

    private function countMap(array $rows, string $key = 'status'): array
    {
        $m = [];
        foreach ($rows as $r) $m[$r[$key]] = (int) $r['c'];
        return $m;
    }

    public function summary(Request $request)
    {
        $u = $this->user($request);
        $q = $request->query();
        [$ssql, $sp] = $this->orderScope($u);
        [$rw, $rp] = $this->range($q, 'o.created_at');
        $ow = implode(' AND ', array_merge(['1=1'], $ssql === '1=1' ? [] : [$ssql], $rw));
        $op = array_merge($sp, $rp);
        $supplierId = $u['role'] === Roles::SUPPLIER ? (int) $u['id'] : null;

        $ordersByStatus = $this->countMap(Sql::rows("SELECT o.status, COUNT(*) c FROM orders o WHERE $ow GROUP BY o.status", $op));
        $money = Sql::one("SELECT COALESCE(SUM(CASE WHEN o.status='Delivered' THEN o.total_amount END),0) sales,
            COALESCE(SUM(CASE WHEN o.status<>'Cancelled' THEN o.total_amount END),0) ordered FROM orders o WHERE $ow", $op);

        [$dw, $dp] = $this->range($q, 'd.assigned_at');
        $dg = implode(' AND ', array_merge(['1=1'], $u['role'] === Roles::DISTRIBUTOR ? ['d.distributor_id = ?'] : [], $u['role'] === Roles::SUPPLIER ? ['o.supplier_id = ?'] : [], $dw));
        $dparams = array_merge(in_array($u['role'], [Roles::DISTRIBUTOR, Roles::SUPPLIER], true) ? [$u['id']] : [], $dp);
        $distByStatus = $this->countMap(Sql::rows("SELECT d.status, COUNT(*) c FROM distributions d JOIN orders o ON o.id = d.order_id WHERE $dg GROUP BY d.status", $dparams));

        $totals = [
            'orders' => array_sum($ordersByStatus), 'sales_total' => $money['sales'], 'ordered_value' => $money['ordered'],
            'pending_distributions' => ($distByStatus['Assigned'] ?? 0) + ($distByStatus['In Transit'] ?? 0) + ($distByStatus['Failed'] ?? 0),
            'completed_deliveries' => $distByStatus['Delivered'] ?? 0,
        ];
        $stock = null;
        if ($u['role'] !== Roles::DISTRIBUTOR) {
            $pr = Sql::one('SELECT COUNT(*) products, COALESCE(SUM(i.quantity),0) units FROM products p JOIN inventory i ON i.product_id = p.id ' . ($supplierId ? 'WHERE p.supplier_id = ?' : ''), $supplierId ? [$supplierId] : []);
            $stock = Stock::summary($supplierId);
            $totals['products'] = (int) $pr['products'];
            $totals['inventory_units'] = $pr['units'];
            $totals['low_stock'] = $stock['Low Stock'];
            $totals['out_of_stock'] = $stock['Out of Stock'];
            if ($u['role'] === Roles::ADMIN) $totals['users'] = (int) Sql::one('SELECT COUNT(*) c FROM users')['c'];
        }

        // Monthly series: the chosen range, or the last 6 months.
        [$mw, $mp] = $this->range($q, 'o.created_at');
        $mcond = implode(' AND ', array_merge(["o.status <> 'Cancelled'"], $ssql === '1=1' ? [] : [$ssql], $mw ?: ["o.created_at >= DATE_SUB(DATE_FORMAT(NOW(), '%Y-%m-01'), INTERVAL 5 MONTH)"]));
        $monthly = Sql::rows("SELECT DATE_FORMAT(o.created_at, '%Y-%m') AS month, COUNT(*) AS orders, COALESCE(SUM(o.total_amount),0) AS amount FROM orders o WHERE $mcond GROUP BY month ORDER BY month", array_merge($sp, $mp));

        $top = Sql::rows("SELECT i.product_name AS name, i.unit, SUM(i.quantity) AS qty, SUM(i.subtotal) AS amount FROM order_items i JOIN orders o ON o.id = i.order_id
            WHERE o.status <> 'Cancelled' AND $ow GROUP BY i.product_id, i.product_name, i.unit ORDER BY amount DESC LIMIT 6", $op);
        $byCat = Sql::rows("SELECT c.name AS category, SUM(i.subtotal) AS amount FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id JOIN categories c ON c.id = p.category_id
            WHERE o.status <> 'Cancelled' AND $ow GROUP BY c.id, c.name ORDER BY amount DESC", $op);
        return $this->json(['data' => ['totals' => $totals, 'orders_by_status' => $ordersByStatus, 'distributions_by_status' => $distByStatus, 'stock_status' => $stock,
            'monthly' => $monthly, 'top_products' => $top, 'sales_by_category' => $byCat]]);
    }

    public function dashboardExtras(Request $request)
    {
        $u = $this->user($request);
        $out = [];
        if (in_array($u['role'], [Roles::ADMIN, Roles::SUPPLIER], true)) {
            $sup = $u['role'] === Roles::SUPPLIER;
            $out['low_stock'] = Sql::rows('SELECT p.id, p.name, p.unit, i.quantity, i.low_stock_threshold AS threshold, ' . Stock::STATUS_SQL . ' AS status
                FROM inventory i JOIN products p ON p.id = i.product_id WHERE p.is_available = 1 AND i.quantity <= i.low_stock_threshold ' . ($sup ? 'AND p.supplier_id = ?' : '') . ' ORDER BY i.quantity LIMIT 6', $sup ? [$u['id']] : []);
        }
        if ($u['role'] === Roles::ADMIN) {
            $out['activity'] = Sql::rows('SELECT l.action, l.details, l.created_at, u.name AS user FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 8');
        }
        return $this->json(['data' => (object) $out]);
    }

    public function activity(Request $request)
    {
        $q = $request->query();
        [$page, $limit, $offset] = V::page($q, 15);
        $w = [];
        $p = [];
        if (!empty($q['q'])) { $w[] = '(l.action LIKE ? OR l.details LIKE ? OR u.name LIKE ?)'; $l = V::like((string) $q['q']); array_push($p, $l, $l, $l); }
        [$rw, $rp] = $this->range($q, 'l.created_at');
        $w = array_merge($w, $rw);
        $p = array_merge($p, $rp);
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $total = (int) Sql::one("SELECT COUNT(*) c FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id $where", $p)['c'];
        $data = Sql::rows("SELECT l.id, l.action, l.details, l.ip_address, l.created_at, u.name AS user FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id $where ORDER BY l.id DESC LIMIT $limit OFFSET $offset", $p);
        return $this->json(V::pageResult($data, $total, $page, $limit));
    }

    private function csvCell($v): string
    {
        $s = $v === null ? '' : (string) $v;
        if (preg_match('/^[=+\-@\t\r]/', $s)) $s = "'" . $s; // neutralize spreadsheet formula injection
        return preg_match('/[",\n\r]/', $s) ? '"' . str_replace('"', '""', $s) . '"' : $s;
    }

    public function exportCsv(Request $request)
    {
        $u = $this->user($request);
        $q = $request->query();
        $type = $q['type'] ?? '';
        [$ssql, $sp] = $this->orderScope($u);
        if ($type === 'orders') {
            [$rw, $rp] = $this->range($q, 'o.created_at');
            $w = implode(' AND ', array_merge([$ssql], $rw));
            $head = ['Reference', 'Date', 'Buyer', 'Supplier', 'Items', 'Total (PHP)', 'Status'];
            $data = Sql::rows("SELECT o.reference, o.created_at, b.name buyer, s.name supplier, (SELECT GROUP_CONCAT(CONCAT(i.product_name,' x',i.quantity,' ',i.unit) SEPARATOR '; ') FROM order_items i WHERE i.order_id=o.id) items, o.total_amount, o.status
                FROM orders o JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.supplier_id WHERE $w ORDER BY o.created_at DESC", array_merge($sp, $rp));
        } elseif ($type === 'inventory' && $u['role'] !== Roles::DISTRIBUTOR) {
            $sup = $u['role'] === Roles::SUPPLIER;
            $head = ['Product', 'Category', 'Supplier', 'Quantity', 'Unit', 'Low-stock threshold', 'Status'];
            $data = Sql::rows('SELECT p.name, c.name cat, s.name supplier, i.quantity, p.unit, i.low_stock_threshold, ' . Stock::STATUS_SQL . ' st FROM inventory i JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id JOIN users s ON s.id=p.supplier_id '
                . ($sup ? 'WHERE p.supplier_id = ?' : '') . ' ORDER BY p.name', $sup ? [$u['id']] : []);
        } elseif ($type === 'distributions') {
            [$rw, $rp] = $this->range($q, 'd.assigned_at');
            $w = implode(' AND ', array_merge(['1=1'], $u['role'] === Roles::DISTRIBUTOR ? ['d.distributor_id = ?'] : [], $u['role'] === Roles::SUPPLIER ? ['o.supplier_id = ?'] : [], $rw));
            $head = ['Delivery', 'Order', 'Buyer', 'Destination', 'Distributor', 'Assigned', 'Delivered', 'Status'];
            $data = Sql::rows("SELECT d.reference, o.reference oref, b.name buyer, d.destination, x.name distributor, d.assigned_at, d.delivered_at, d.status FROM distributions d JOIN orders o ON o.id=d.order_id JOIN users b ON b.id=o.buyer_id JOIN users x ON x.id=d.distributor_id
                WHERE $w ORDER BY d.assigned_at DESC", array_merge(in_array($u['role'], [Roles::DISTRIBUTOR, Roles::SUPPLIER], true) ? [$u['id']] : [], $rp));
        } else {
            throw new ApiException(422, 'Unknown report type.');
        }
        $lines = [implode(',', array_map([$this, 'csvCell'], $head))];
        foreach ($data as $r) $lines[] = implode(',', array_map([$this, 'csvCell'], array_values($r)));
        return response("\xEF\xBB\xBF" . implode("\r\n", $lines), 200, [
            'Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="agridistribute-' . $type . '-' . date('Y-m-d') . '.csv"',
        ]);
    }

    public function notifications(Request $request)
    {
        $u = $this->user($request);
        $n = [];
        if (in_array($u['role'], [Roles::ADMIN, Roles::SUPPLIER], true)) {
            $sid = $u['role'] === Roles::SUPPLIER ? (int) $u['id'] : null;
            $low = Sql::rows('SELECT p.name, p.unit, i.quantity, ' . Stock::STATUS_SQL . ' st FROM inventory i JOIN products p ON p.id=i.product_id WHERE p.is_available=1 AND i.quantity <= i.low_stock_threshold ' . ($sid ? 'AND p.supplier_id=?' : '') . ' ORDER BY i.quantity LIMIT 5', $sid ? [$sid] : []);
            foreach ($low as $r) $n[] = ['title' => $r['st'] === 'Out of Stock' ? 'Out of stock' : 'Low stock alert', 'text' => $r['name'] . ': ' . \App\Support\Num::fmt($r['quantity']) . ' ' . $r['unit'] . ' left', 'link' => 'page.html?p=inventory'];
            $pend = (int) Sql::one("SELECT COUNT(*) c FROM orders o WHERE o.status='Pending' " . ($sid ? 'AND o.supplier_id=?' : ''), $sid ? [$sid] : [])['c'];
            if ($pend) $n[] = ['title' => 'Orders awaiting confirmation', 'text' => "$pend pending order(s)", 'link' => 'page.html?p=orders'];
        }
        if ($u['role'] === Roles::DISTRIBUTOR) {
            $ready = (int) Sql::one("SELECT COUNT(*) c FROM orders o LEFT JOIN distributions d ON d.order_id=o.id WHERE o.status='Ready for Distribution' AND d.id IS NULL")['c'];
            if ($ready) $n[] = ['title' => 'Orders ready for distribution', 'text' => "$ready order(s) waiting for a distributor", 'link' => 'page.html?p=orders'];
            $mine = (int) Sql::one("SELECT COUNT(*) c FROM distributions WHERE distributor_id=? AND status IN ('Assigned','In Transit')", [$u['id']])['c'];
            if ($mine) $n[] = ['title' => 'Active deliveries', 'text' => "$mine delivery(ies) assigned to you", 'link' => 'page.html?p=deliveries'];
        }
        if ($u['role'] === Roles::BUYER) {
            foreach (Sql::rows("SELECT o.reference, h.status, h.created_at FROM order_status_history h JOIN orders o ON o.id=h.order_id WHERE o.buyer_id=? AND h.created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY) AND h.status <> 'Pending' ORDER BY h.id DESC LIMIT 6", [$u['id']]) as $r) {
                $n[] = ['title' => 'Order ' . $r['status'], 'text' => $r['reference'], 'link' => 'marketplace.html#orders', 'time' => $r['created_at']];
            }
        }
        return $this->json(['data' => $n]);
    }
}
