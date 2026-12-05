import { createRoot } from 'react-dom/client';
import '@fontsource/noto-sans-sc/chinese-simplified-400.css';
import '@fontsource/noto-sans-sc/chinese-simplified-700.css';
import { Workspace } from './app/Workspace';
import './styles.css';

createRoot(document.getElementById('root')!).render(<Workspace />);
