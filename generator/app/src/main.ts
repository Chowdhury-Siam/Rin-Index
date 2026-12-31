import { mount } from 'svelte';
import '@fontsource-variable/mona-sans';
// Rin Index's own design system, used unchanged.
import '../../../ui/src/styles/tokens.css';
import '../../../ui/src/styles/app.css';
import '../../../ui/src/styles/components.css';
import '../../../ui/src/styles/shell.css';
import '../../../ui/src/styles/index.css';
import '../../../ui/src/styles/options.css';
import './generator.css';
import App from './App.svelte';
mount(App, { target: document.getElementById('app')! });
