<?php

namespace App\Http\Controllers;

use App\Support\ApiException;
use App\Support\Activity;
use App\Support\Img;
use App\Support\Products;
use App\Support\Responds;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\Stock;
use App\Support\V;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ProductController extends Controller
{
    use Responds;

    const UNITS = ['kg', 'g', 'sack', 'bundle', 'piece', 'tray', 'dozen', 'crate', 'liter', 'pack'];

    private function isSupplier(array $u): bool
    {
        return $u['role'] === Roles::SUPPLIER;
    }

    private function rules(): array
    {
        return [
            'name' => ['label' => 'Product name', 'min' => 2, 'max' => 120],
            'category_id' => ['type' => 'int', 'label' => 'Category', 'min' => 1],
            'description' => ['max' => 2000, 'required' => false, 'nullable' => true],
            'price' => ['type' => 'number', 'label' => 'Price', 'min' => 0, 'max' => 9999999],
            'unit' => ['type' => 'enum', 'values' => self::UNITS, 'label' => 'Unit'],
            'is_available' => ['type' => 'bool', 'required' => false, 'default' => true],
            'low_stock_threshold' => ['type' => 'number', 'label' => 'Low-stock threshold', 'min' => 0, 'max' => 9999999, 'required' => false, 'default' => 10],
        ];
    }

    public function units()
    {
        return $this->json(['data' => self::UNITS]);
    }

    public function list(Request $request)
    {
        $u = $this->user($request);
        $q = $request->query();
        [$page, $limit, $offset] = V::page($q);
        $supplierId = $this->isSupplier($u) ? (int) $u['id'] : ((int) ($q['supplier'] ?? 0) ?: null);
        [$data, $total] = Products::list(['q' => $q['q'] ?? '', 'category' => $q['category'] ?? '', 'status' => $q['status'] ?? '', 'supplierId' => $supplierId], $limit, $offset);
        return $this->json(V::pageResult($data, $total, $page, $limit, ['summary' => Products::summary($this->isSupplier($u) ? (int) $u['id'] : null)]));
    }

    public function get(Request $request, $id)
    {
        $u = $this->user($request);
        $p = Products::byId((int) $id);
        if (!$p || ($this->isSupplier($u) && (int) $p['supplier_id'] !== (int) $u['id'])) throw new ApiException(404, 'Product not found.');
        return $this->json(['data' => $p]);
    }

    public function create(Request $request)
    {
        $u = $this->user($request);
        $file = Img::check($request);
        $path = null;
        try {
            $schema = $this->rules() + ['initial_stock' => ['type' => 'number', 'label' => 'Initial stock', 'min' => 0, 'max' => 9999999, 'required' => false, 'default' => 0]];
            if (!$this->isSupplier($u)) $schema['supplier_id'] = ['type' => 'int', 'label' => 'Supplier', 'min' => 1];
            $d = V::validate($request->all(), $schema);
            $supplierId = $this->isSupplier($u) ? (int) $u['id'] : $d['supplier_id'];
            $sup = Sql::one("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND r.name = 'Farmer/Supplier' AND u.status = 'Active'", [$supplierId]);
            if (!$sup) throw new ApiException(422, 'Please correct the highlighted fields.', ['supplier_id' => 'Choose an active supplier.']);
            if (!Sql::one('SELECT id FROM categories WHERE id = ?', [$d['category_id']])) throw new ApiException(422, 'Please correct the highlighted fields.', ['category_id' => 'Choose a valid category.']);
            if ($file) $path = Img::store($file);
            $id = DB::transaction(function () use ($d, $supplierId, $path, $u) {
                $pid = Sql::insert('INSERT INTO products (supplier_id,category_id,name,description,price,unit,image_path,is_available) VALUES (?,?,?,?,?,?,?,?)',
                    [$supplierId, $d['category_id'], $d['name'], $d['description'] ?? null, $d['price'], $d['unit'], $path, $d['is_available'] ? 1 : 0]);
                Sql::run('INSERT INTO inventory (product_id, quantity, low_stock_threshold) VALUES (?,0,?)', [$pid, $d['low_stock_threshold']]);
                if ($d['initial_stock'] > 0) Stock::applyChange($pid, (float) $d['initial_stock'], 'initial', null, 'Initial stock', (int) $u['id']);
                return $pid;
            });
            Activity::log($request, 'Product created', "{$d['name']} ({$d['initial_stock']} {$d['unit']})");
            return $this->json(['data' => Products::byId($id)], 201);
        } catch (\Throwable $e) {
            Img::remove($path);
            throw $e;
        }
    }

    public function update(Request $request, $id)
    {
        $u = $this->user($request);
        $file = Img::check($request);
        $path = null;
        try {
            $cur = Products::byId((int) $id);
            if (!$cur || ($this->isSupplier($u) && (int) $cur['supplier_id'] !== (int) $u['id'])) throw new ApiException(404, 'Product not found.');
            $d = V::validate($request->all(), $this->rules());
            if (!Sql::one('SELECT id FROM categories WHERE id = ?', [$d['category_id']])) throw new ApiException(422, 'Please correct the highlighted fields.', ['category_id' => 'Choose a valid category.']);
            $removing = (string) $request->input('remove_image') === 'true';
            if ($file) $path = Img::store($file);
            $image = $path ?: ($removing ? null : $cur['image_path']);
            DB::transaction(function () use ($d, $image, $cur) {
                Sql::run('UPDATE products SET category_id=?, name=?, description=?, price=?, unit=?, image_path=?, is_available=? WHERE id=?',
                    [$d['category_id'], $d['name'], $d['description'] ?? null, $d['price'], $d['unit'], $image, $d['is_available'] ? 1 : 0, $cur['id']]);
                Sql::run('UPDATE inventory SET low_stock_threshold=? WHERE product_id=?', [$d['low_stock_threshold'], $cur['id']]);
            });
            if ($cur['image_path'] && $cur['image_path'] !== $image) Img::remove($cur['image_path']);
            Activity::log($request, 'Product updated', $d['name']);
            return $this->json(['data' => Products::byId((int) $cur['id'])]);
        } catch (\Throwable $e) {
            Img::remove($path);
            throw $e;
        }
    }

    public function remove(Request $request, $id)
    {
        $u = $this->user($request);
        $cur = Products::byId((int) $id);
        if (!$cur || ($this->isSupplier($u) && (int) $cur['supplier_id'] !== (int) $u['id'])) throw new ApiException(404, 'Product not found.');
        if ((int) Sql::one('SELECT COUNT(*) c FROM order_items WHERE product_id = ?', [$cur['id']])['c'] > 0) {
            throw new ApiException(409, 'This product appears in existing orders, so it cannot be deleted. Mark it as unavailable instead.');
        }
        Sql::run('DELETE FROM products WHERE id = ?', [$cur['id']]);
        Img::remove($cur['image_path']);
        Activity::log($request, 'Product deleted', $cur['name']);
        return $this->json(['message' => 'Product deleted.']);
    }
}
