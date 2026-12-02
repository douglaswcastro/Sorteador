# Sorteador

Site de sorteios online: rápido, justo e sem cadastro. Feito com HTML, CSS e JavaScript puros, sem dependências nem build.

## Recursos

- **Nomes**: sorteia 1 ou mais vencedores de uma lista. Importa .txt/.csv, remove duplicados, embaralha e pode remover os sorteados da lista.
- **Números**: intervalo personalizado, com ou sem repetição, ordenação e atalhos prontos.
- **Roleta**: roda animada com som e opção de remover o item sorteado.
- **Times**: divide participantes em N times ou em times de N pessoas, de forma equilibrada.
- **Quem Leva o Quê?**: divide as comidas e bebidas da ceia entre as pessoas de forma equilibrada, com sugestões de pratos de Natal e cópia formatada para WhatsApp.
- **Amigo Secreto**: ninguém tira a si mesmo, aceita restrições (ex.: casais) e gera um link individual para cada participante descobrir só o seu amigo.
- **Moeda & Dados**: cara ou coroa com placar; dados D4 a D100.
- **Histórico** dos últimos 50 sorteios, modo **tela cheia** para apresentações, **tema claro/escuro**, botões de copiar resultado e atalho `Ctrl + Enter`.

## Justiça do sorteio

Todo sorteio usa `crypto.getRandomValues` (gerador criptográfico do navegador) com amostragem por rejeição, que elimina o viés de módulo, e Fisher–Yates para embaralhar. Nenhum dado sai do navegador: listas e histórico ficam no `localStorage`.

## Como usar

Abra o `index.html` no navegador. Para publicar, basta hospedar a pasta em qualquer serviço de site estático (GitHub Pages, Netlify, Vercel, Cloudflare Pages).

```
index.html      página
css/styles.css  estilos
js/app.js       lógica dos sorteios
```
