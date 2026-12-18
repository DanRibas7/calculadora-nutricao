# Precificação de Produtos (padaria)

Aplicativo web (React + TypeScript + Tailwind CSS) para cadastrar produtos de revenda,
ingredientes e receitas, calcular custos e definir preços de venda pelos multiplicadores
da padaria. Os custos das receitas são **sempre** calculados a partir da referência ao
ingrediente: quando um preço de compra muda, todas as receitas, preços sugeridos e
indicadores são recalculados automaticamente.

## Telas
| Tela | O que faz |
|---|---|
| Painel | Indicadores, alertas de aumento de preço, atalhos |
| Revenda | Cadastro de produtos comprados prontos, preço na hora com explicação |
| Ingredientes | Banco central de insumos, conversão kg→g / L→ml, custo por g/ml/un, histórico de preço, equivalências opcionais (ex.: 1 ovo = 50 g) |
| Receitas | Montagem com ingredientes do banco, custo por ingrediente, custo unitário, preço sugerido, ficha técnica para impressão, duplicação |
| Lista de preços | Revenda + produção, filtros, busca, ordenação, exportação CSV (Excel) |
| Atualizar valores | Atualização rápida de vários preços de compra com relatório do recálculo |
| Histórico | Histórico de custos dos produtos e de preços dos ingredientes |
| Configurações | Categorias e multiplicadores (PIN de administrador opcional), dados na nuvem opcional, backup/restauração |

## Onde os dados ficam (cada aparelho escolhe)
- **Só neste aparelho (padrão):** os dados ficam no navegador do aparelho, persistentes. Nada a configurar.
- **Na nuvem (opcional, Supabase/PostgreSQL com login):** ative em **Configurações → Dados na nuvem**. A própria tela guia os passos:
  1. criar conta e projeto em supabase.com;
  2. rodar o script `supabase/schema.sql` no SQL Editor (botões "Copiar script" / "Baixar script");
  3. colocar o endereço do app em *Authentication → URL Configuration → Site URL*;
  4. colar a *Project URL* e a chave *anon public* e clicar em "Testar e ativar".
  Depois o app pede para criar a conta (e-mail e senha). Os dados que já estavam no aparelho podem ser levados para a nuvem.
  Para outros aparelhos, use "Copiar link para outro aparelho" e entre com a mesma conta.
  Para desistir, "Usar só este aparelho" (com opção de copiar os dados da nuvem para o aparelho).
- Opcionalmente, a publicação pode já vir configurada com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (ver `.env.example`); cada aparelho ainda pode escolher "não usar a nuvem".

Cada conta só acessa os próprios dados (Row Level Security). A chave *anon* é pública por natureza; a proteção vem do login.

## Cálculos
- `src/lib/calc.ts` usa decimal.js (40 dígitos); nada é arredondado antes do resultado final. Exibição com 2 casas (arredondamento meio-para-cima: 3,50 × 3,33 = R$ 11,66); custos por grama com até 6 casas.
- Não há conversão automática massa ↔ volume ↔ unidade; só com equivalência informada no ingrediente.
- Divisões por zero e quantidades inválidas são bloqueadas.

## Comandos
```bash
npm install
npm run dev      # desenvolvimento
npm test         # testes dos cálculos e do recálculo automático
npm run build    # gera ../precificacao (site estático)
```
