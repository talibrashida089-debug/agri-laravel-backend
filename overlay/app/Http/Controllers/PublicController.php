<?php

namespace App\Http\Controllers;

use App\Support\Products;
use App\Support\Responds;
use App\Support\Sql;
use App\Support\V;
use Illuminate\Http\Request;

class PublicController extends Controller
{
    use Responds;

    public function products(Request $request)
    {
        $q = $request->query();
        [$page, $limit, $offset] = V::page($q, 12);
        [$rows, $total] = Products::list(['q' => $q['q'] ?? '', 'category' => $q['category'] ?? '', 'publicOnly' => true], $limit, $offset);
        $data = array_map(fn ($p) => ['id' => $p['id'], 'name' => $p['name'], 'description' => $p['description'], 'price' => $p['price'], 'unit' => $p['unit'],
            'image_path' => $p['image_path'], 'category' => $p['category'], 'supplier' => $p['supplier'], 'stock' => $p['stock'], 'status' => $p['status']], $rows);
        return $this->json(V::pageResult($data, $total, $page, $limit));
    }

    public function categories()
    {
        return $this->json(['data' => Sql::rows('SELECT id, name FROM categories ORDER BY name')]);
    }

    public function stats()
    {
        return $this->json(['data' => Sql::one("SELECT
            (SELECT COUNT(*) FROM products WHERE is_available = 1) AS products,
            (SELECT COUNT(*) FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'Farmer/Supplier' AND u.status = 'Active') AS suppliers,
            (SELECT COUNT(*) FROM orders WHERE status = 'Delivered') AS deliveries")]);
    }
}
