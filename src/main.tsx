import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
// vite.config.mjs elige la aplicación: la actual o, en modo «reunion», el caso anterior.
import {App} from '#aplicacion';

createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>);
