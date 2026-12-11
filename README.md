⬡ Workspace - Cronômetros & Anotações
Um ambiente centralizado e minimalista projetado para gerenciamento de tempo e organização de notas sem distrações. 

Link: https://workspace-joaquim.onrender.com/

🚀 Funcionalidades:

✅ Gestão de Tempo Personalizada: Criação de cronômetros normais e regressivos com nomes e cores customizáveis para identificar diferentes tarefas.

✅ Anotações Inteligentes: Bloco de notas com suporte a múltiplas notas, cada uma com sua própria identificação visual e salvamento automático.

✅ Organização Dinâmica: Controles para mover cronômetros e notas conforme a sua prioridade.

✅ Foco Total (Modo Zen): Interface expansível para as notas, ocultando elementos secundários para evitar distrações.

✅ Personalização de Interface: Temas Dark e Light.

✅ Exportação: Geração de um arquivo TXT com os textos das notas e os tempos registrados. Imagens são representadas como marcadores e não podem ser restauradas por esse arquivo.

🛠️ Tecnologias Utilizadas

01. Backend: Node.js para a estrutura do servidor.
02. Frontend: HTML5, CSS3 (utilizando variáveis para temas dinâmicos) e JavaScript puro.
03. Persistência: Notas são sincronizadas com Supabase e mantidas em cache local por usuário. Cronômetros são armazenados localmente por usuário e não sincronizam entre dispositivos.

💻 Como Executar o Projeto

01. Certifique-se de ter o Node.js instalado.
02. Clone o repositório: git clone https://github.com/joaquimgomes8/Node_site_cronometros_anotacoes
03. Copie `.env.example` para `.env` e preencha SUPABASE_URL e SUPABASE_ANON_KEY com os dados do seu projeto (Supabase → Settings → API Keys). Em produção, defina as mesmas variáveis no painel do Render.
04. Execute o SQL de `supabase/migrations/20261202135500_notas_rls.sql` no SQL Editor do projeto Supabase.
05. Acesse a pasta do projeto e inicie o servidor: `npm start`
06. Abra o navegador em: http://localhost:4000

Para executar os testes automatizados, use `npm test`.
   
<img width="1919" height="914" alt="teste" src="https://github.com/user-attachments/assets/1d1394cc-6404-427d-90c1-13d02003cdb2" />
