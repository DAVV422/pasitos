import nx from '@nx/eslint-plugin';
import baseConfig, { sinZodEnElEvento } from '../../eslint.config.mjs';

export default [
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...baseConfig,
  sinZodEnElEvento,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    rules: {
      // `titulo` es el texto de `pxFila` y de otros componentes de @pasitos/ui: sí tiene contenido.
      '@angular-eslint/template/elements-content': [
        'error',
        { allowList: ['aria-label', 'innerHTML', 'title', 'titulo'] },
      ],
    },
  },
];
