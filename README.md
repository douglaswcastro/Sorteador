# 🎲 Sorteador

Site de sorteios online: rápido, justo, gratuito e sem cadastro.
Feito com **HTML, CSS e JavaScript puros**, sem dependências e sem etapa de build. Tudo roda no navegador.

## ✨ Funcionalidades

| Aba | O que faz |
| --- | --- |
| **Nomes** | Sorteia 1 ou mais vencedores de uma lista, com animação de suspense. Importa `.txt`/`.csv`, remove duplicados, embaralha, ordena e pode remover os sorteados da lista. |
| **Números** | Sorteia num intervalo personalizado, com ou sem repetição e com opção de ordenar. Tem atalhos prontos (ex.: 6 de 1–60). |
| **Roleta** | Roda colorida animada, com som de clique e opção de remover o item sorteado. Ótima para lives e aulas. |
| **Times** | Divide participantes em *N times* ou em *times de N pessoas*, de forma equilibrada, com nomes personalizados. |
| **🎄 Quem Leva o Quê?** | Define o que cada pessoa leva para a ceia. Equilibra quando há mais itens que pessoas e marca os itens divididos quando há mais pessoas que itens. Tem sugestões de pratos de Natal e cópia formatada para WhatsApp. |
| **🎁 Amigo Secreto** | Ninguém tira a si mesmo, aceita restrições (ex.: casais não se tiram) e gera um **link individual** para cada participante descobrir só o seu amigo. |
| **Moeda & Dados** | Cara ou coroa com placar, e dados D4 a D100 com soma. |

### Recursos gerais

- 📜 **Histórico** dos últimos 50 sorteios, com clique para copiar
- 🖥️ **Modo tela cheia** para apresentar resultados
- 🌗 **Tema claro/escuro** (segue o sistema por padrão)
- 💾 Listas e configurações **salvas automaticamente** no navegador
- 📋 Botões de **copiar resultado**
- ⌨️ Atalho **`Ctrl + Enter`** para sortear na aba atual
- 📱 Layout **responsivo** (celular, tablet e desktop) e acessível (navegação por teclado, ARIA)

## 🔒 Justiça e privacidade

- Todo sorteio usa `crypto.getRandomValues`, o gerador criptográfico do navegador, com **amostragem por rejeição** (sem viés de módulo) e **Fisher–Yates** para embaralhar.
- **Nenhum dado é enviado a servidores.** Listas, histórico e configurações ficam no `localStorage` do seu navegador.
- No Amigo Secreto, o resultado de cada pessoa fica **embaralhado dentro do próprio link**, então não dá para ler o nome só olhando o endereço. Isso é ofuscação, não criptografia forte, mas é suficiente para uso entre amigos e família.

## 🚀 Como usar

### Localmente

Basta abrir o arquivo `index.html` no navegador.

> ⚠️ Os links individuais do Amigo Secreto só funcionam para outras pessoas depois que o site estiver publicado na internet.

### Publicando (grátis)

O projeto é um site estático e pode ser hospedado em qualquer serviço desse tipo:

- **GitHub Pages:** *Settings → Pages → Build and deployment → Deploy from a branch* e escolha a branch e a pasta `/ (root)`
- **Netlify**, **Vercel** ou **Cloudflare Pages:** importe o repositório, sem comando de build

## 📁 Estrutura

```
├── index.html       # página e marcação de todas as abas
├── css/
│   └── styles.css   # estilos, temas e responsividade
└── js/
    └── app.js       # lógica dos sorteios, histórico e persistência
```

## 📄 Licença

Distribuído sob a licença MIT. Veja [LICENSE](LICENSE).
