import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const local = path => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => {
  const meeting = mode === 'reunion', source = local('./.analysis/source-data.reunion.json');
  if (meeting && !existsSync(source)) throw new Error('El modo reunión requiere los datos locales de la sesión original.');
  return {
    plugins: [react()],
    resolve: {
      alias: [
        { find: '#aplicacion', replacement: local(meeting ? './src/caso-anterior/entrada.tsx' : './src/App.tsx') },
        ...(meeting ? [{ find: /^\.\/source-data\.json$/, replacement: source }] : []),
      ],
    },
    // Un solo archivo de código: el HTML autónomo lo necesita. Por eso el aviso de tamaño sale sobrando.
    build: { chunkSizeWarningLimit: 1500 },
  };
});
