import { useEffect, useState } from 'react';
import { Modal } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Botão "Instalar no aparelho": usa o pedido nativo do navegador ou mostra o passo a passo. */
export function InstallButton({ className = '' }: { className?: string }) {
  const [, force] = useState(0);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  if (isStandalone()) return null;

  async function install() {
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      force((n) => n + 1);
    } else setHelp(true);
  }

  return (
    <>
      <button className={className} onClick={install}>📲 Instalar no aparelho</button>
      {help && (
        <Modal title="Instalar o aplicativo" onClose={() => setHelp(false)}>
          <div className="space-y-5 text-lg">
            <p>Instalando, o app ganha um ícone na tela inicial (ou na área de trabalho) e abre em tela cheia, como um aplicativo baixado.</p>
            {isIOS() ? (
              <ol className="list-decimal pl-6 space-y-2">
                <li>Abra este site no <strong>Safari</strong>.</li>
                <li>Toque no botão <strong>Compartilhar</strong> (quadrado com seta para cima ⬆️).</li>
                <li>Escolha <strong>Adicionar à Tela de Início</strong> e toque em <strong>Adicionar</strong>.</li>
              </ol>
            ) : (
              <>
                <div>
                  <h3 className="font-extrabold">Celular Android (Chrome)</h3>
                  <ol className="list-decimal pl-6 space-y-1">
                    <li>Toque no menu <strong>⋮</strong> no canto superior direito.</li>
                    <li>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
                  </ol>
                </div>
                <div>
                  <h3 className="font-extrabold">Computador (Chrome ou Edge)</h3>
                  <ol className="list-decimal pl-6 space-y-1">
                    <li>Clique no ícone de instalar <strong>⊕</strong> no fim da barra de endereço,<br />ou no menu <strong>⋮</strong> → <strong>Instalar Precificação de Produtos</strong>.</li>
                    <li>O app aparece no menu Iniciar e pode ser fixado na área de trabalho ou na barra de tarefas.</li>
                  </ol>
                </div>
              </>
            )}
            <p className="text-brown-600">
              {isIOS()
                ? 'Atenção: no iPhone, o app instalado guarda os dados separados do Safari. Depois de instalar, use sempre o ícone (para levar os dados, use Configurações → Baixar backup / Restaurar backup, ou ative a nuvem).'
                : 'O app instalado usa os mesmos dados deste navegador, neste aparelho.'}
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
