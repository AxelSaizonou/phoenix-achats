import { types } from 'pg';

// Identifiants (bigint) et montants (numeric) renvoyés en nombres JavaScript : les identifiants
// restent très en dessous de 2^53, les montants ont 2 décimales (affichage et calculs simples).
types.setTypeParser(20, (v) => Number(v));
types.setTypeParser(1700, (v) => Number(v));
