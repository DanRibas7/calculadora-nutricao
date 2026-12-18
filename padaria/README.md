# Padaria · Sistema de Precificação Inteligente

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
| Multiplicadores | Edição das categorias/multiplicadores (PIN de administrador opcional), backup/restauração |

## Banco de dados
- **Sem configuração:** os dados ficam salvos no navegador do aparelho (persistentes, continuam após fechar o app). Na primeira abertura são carregados exemplos.
- **Supabase (PostgreSQL + login):** para acessar de vários aparelhos.
  1. Crie um projeto em supabase.com e rode `supabase/schema.sql` no SQL Editor (tabelas, chaves estrangeiras e Row Level Security por usuário).
  2. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
  3. `npm run build`. O app passa a exigir login (e-mail e senha).

Dados do modo local podem ser levados para a nuvem com **Multiplicadores → Baixar backup** e depois **Restaurar backup** já logado.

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
