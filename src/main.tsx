import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {I18nProvider} from './i18n';
import {applyTheme, getSavedTheme} from './utils/theme';
import './index.css';

applyTheme(getSavedTheme(), false);

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <App />
  </I18nProvider>
);
