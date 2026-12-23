import Legacy from './App';
import {ThemeProvider} from './Theme';
import './styles.css';
import './readability.css';
import './theme.css';

export const App = () => <ThemeProvider><Legacy/></ThemeProvider>;
