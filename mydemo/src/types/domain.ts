// Tipe domain bersama. Ini placeholder Fase 1.
// Tipe database akan digenerate dari skema yang sudah disetujui di Fase 2.

/** Tiga level admin tetap (blueprint 3.10A) plus customer. */
export type AppRole = 'master_admin' | 'supervisor_admin' | 'staff_cashier' | 'staff_pets' | 'staff_admin' | 'customer';

/** Tiga permukaan aplikasi, satu codebase. */
export type Surface = 'admin' | 'storefront' | 'pet';
