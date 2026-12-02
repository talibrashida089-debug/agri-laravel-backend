<?php

namespace App\Support;

class Roles
{
    const ADMIN = 'Administrator';
    const SUPPLIER = 'Farmer/Supplier';
    const DISTRIBUTOR = 'Distributor';
    const BUYER = 'Buyer';
    const ALL = [self::ADMIN, self::SUPPLIER, self::DISTRIBUTOR, self::BUYER];
}
