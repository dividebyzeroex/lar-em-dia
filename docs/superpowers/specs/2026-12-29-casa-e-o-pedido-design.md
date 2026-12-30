# A casa é o pedido: novo layout do Lustrei

Aprovado pelo João em 29/12/2026, a partir da prévia.

- **Conceito:** a cliente monta a casa com + e -, a diarista recebe a mesma casa, e no fim ela brilha (`House.tsx`).
- **Dois lados:** amarelo é a cliente (`.lado-cliente`), turquesa é a diarista (`.lado-diarista`). Enquanto o pedido está com as diaristas, a tela da cliente fica turquesa. As classes trocam as variáveis de base; superfícies claras voltam à letra escura sozinhas.
- **Forma:** uma letra só (Gabarito), cores chapadas, sem sombra, linhas em vez de pilhas de cartões, um botão principal por tela.
- **Caminho único:** casa, dia, "Tem pressa ou quer comparar?", contato. Express e pedido comum usam as mesmas peças (`Scene`, `HouseStart`).
- **Preço:** `price_guide()` só mostra faixa quando 5 ou mais diaristas já deram preço para aquele tamanho. Sem isso, "a partir de".
- **Diarista:** no dia, um passo de cada vez (estou indo, cheguei, terminei) e a trilha (`JobTrail`).
