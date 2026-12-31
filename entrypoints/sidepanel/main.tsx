import { render } from '@solidjs/web';
import '../../src/styles/tailwind.css';
import './style.css';
import { App } from './App';

render(() => <App />, document.getElementById('root')!);
