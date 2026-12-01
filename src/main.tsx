import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyAppearance } from './utils/appearance';
import { readUiPrefs } from './utils/uiPrefs';

// Applied before the first render so the app never flashes the default look.
applyAppearance(readUiPrefs());

createRoot(document.getElementById('root')!).render(<App />);
