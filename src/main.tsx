import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { isTauriEnvironment, loadPersistedStateNative } from './lib/fileAccess';
import './index.css';

async function bootstrap() {
  let initialNativeState = null;
  let recoveredNotice: string | null = null;

  if (isTauriEnvironment()) {
    const loaded = await loadPersistedStateNative();
    initialNativeState = loaded.state;
    if (loaded.recoveredFromCorruptPrimary) {
      recoveredNotice = 'Recovered saved library from backup after an unexpected shutdown.';
    }
  }

  createRoot(document.getElementById('root')!).render(
    <App initialNativeState={initialNativeState} recoveredNotice={recoveredNotice} />,
  );
}

void bootstrap();
