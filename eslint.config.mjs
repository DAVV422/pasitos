import nx from '@nx/eslint-plugin';

/** Verbos técnicos en español que no pueden empezar un nombre de función (D39: verbos en inglés). */
const VERBOS_EN_ESPANOL =
  '^(crear|obtener|buscar|actualizar|borrar|eliminar|listar|guardar|enviar|validar|calcular|es|tiene|puede)[A-Z]';

const TAMANOS_DE_TAILWIND = '/(^|[^a-z-])text-(xs|sm|base|lg|[2-9]?xl)([^a-z-]|$)/';

/**
 * Para /app, /sala, /mesa, /sitio y sus librerías (libs/ui, libs/web-core): las apps del evento
 * (internet a veces lento) no cargan los esquemas Zod: lo que necesitan de libs/dominio está en
 * su entrada sin Zod (`@pasitos/dominio`). Se suma en el eslint.config.mjs de cada una.
 */
export const sinZodEnElEvento = {
  files: ['**/*.ts'],
  ignores: ['**/*.spec.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: '@pasitos/dominio/esquemas',
            message:
              'Las apps del evento no cargan Zod: importa de @pasitos/dominio (sin esquemas).',
          },
        ],
      },
    ],
  },
};

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/out-tsc',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
      'contracts/**',
      'libs/db/migraciones/**',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      // Límites entre proyectos (T-001 §4). /app nunca importa código del panel.
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: false,
          allow: [
            '^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$',
            // Pasos del build que comparten los webpack.config.js.
            '^.*/tools/webpack/[\\w-]+$',
          ],
          depConstraints: [
            {
              sourceTag: 'scope:asistente',
              onlyDependOnLibsWithTags: ['scope:compartido', 'scope:ui', 'scope:web'],
            },
            {
              sourceTag: 'scope:terminal',
              onlyDependOnLibsWithTags: ['scope:compartido', 'scope:ui', 'scope:web'],
            },
            {
              // libs/panel (ajuste 12 de la fase 2): lo común de /admin y /plataforma.
              sourceTag: 'scope:panel',
              onlyDependOnLibsWithTags: [
                'scope:compartido',
                'scope:ui',
                'scope:web',
                'scope:panel',
              ],
            },
            {
              sourceTag: 'scope:publico',
              onlyDependOnLibsWithTags: ['scope:compartido', 'scope:ui', 'scope:web'],
            },
            {
              sourceTag: 'scope:servidor',
              onlyDependOnLibsWithTags: ['scope:compartido', 'scope:servidor', 'scope:testing'],
            },
            { sourceTag: 'scope:compartido', onlyDependOnLibsWithTags: ['scope:compartido'] },
            { sourceTag: 'scope:ui', onlyDependOnLibsWithTags: ['scope:compartido', 'scope:ui'] },
            { sourceTag: 'scope:web', onlyDependOnLibsWithTags: ['scope:compartido', 'scope:web'] },
            {
              sourceTag: 'scope:testing',
              onlyDependOnLibsWithTags: ['scope:compartido', 'scope:testing'],
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': 'error',
      // `import { z }` arrastra todo Zod (unos 75 KB comprimidos en el navegador, con todos los
      // idiomas); `import * as z` deja solo lo que se usa (unos 23 KB).
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ImportDeclaration[source.value='zod'][importKind!='type'] > ImportSpecifier[imported.name='z']",
          message: "Usa `import * as z from 'zod'`: así el paquete solo lleva lo que se usa.",
        },
        ...['TemplateElement[value.raw=PATRON]', 'Literal[value=PATRON]'].map((selector) => ({
          // Escala de texto (T-M306): los tamaños de Tailwind están apagados y no harían nada.
          selector: selector.replace('PATRON', TAMANOS_DE_TAILWIND),
          message:
            'Usa un tamaño de la escala: text-display, titulo, seccion, destacado, lectura, secundario o etiqueta.',
        })),
      ],
      // Nomenclatura (Reglas generales §2.2, D39). El prefijo is/has/can de los booleanos
      // necesita análisis de tipos (lento): se revisa en el PR.
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'variable', format: ['camelCase', 'UPPER_CASE', 'PascalCase'] },
        { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'enumMember', format: ['PascalCase', 'UPPER_CASE'] },
        { selector: ['objectLiteralProperty', 'typeProperty'], format: null },
        { selector: 'import', format: null },
        {
          selector: ['function', 'method'],
          format: ['camelCase'],
          custom: { regex: VERBOS_EN_ESPANOL, match: false },
        },
      ],
    },
  },
  {
    // Scripts, migraciones y el arranque de las apps pueden escribir en la consola.
    files: ['**/tools/**', '**/src/cli/**', '**/src/main.ts', '**/src/server.ts'],
    rules: { 'no-console': 'off' },
  },
];
