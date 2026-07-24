# Gerenciador Esfera Arquitetura

Sistema interno de gestão para escritório de arquitetura. Roda localmente em Windows e centraliza clientes, projetos, documentos, horas trabalhadas e integração com Trello e WordPress.

---

## Funcionalidades

- **Clientes** — cadastro completo com dados pessoais (incluindo data de nascimento), endereço residencial e da obra, tipo de projeto e observações
- **Aniversários** — lista de clientes aniversariantes nos próximos 7 dias com atalho direto para WhatsApp
- **Projetos / Trello** — leitura do quadro Trello em tempo real, vínculo de cards com clientes, histórico de movimentações com filtros
- **Documentos** — geração de documentos Word a partir de templates `.docx`, controle de contrato assinado, upload de arquivos e fotos para WordPress
- **Horas trabalhadas** — apontamento de horas por colaborador, projeto e etapa; relatório consolidado para o administrador
- **Usuários** — controle de acesso por perfil (Administrador / Funcionário), troca de senha pelo próprio usuário
- **Configurações** — integração Trello (API Key, Token, Board ID), integração WordPress, caminhos do banco e documentos
- **Segurança** — autenticação JWT, senhas com hash bcrypt, Google Authenticator (TOTP) para recuperação

---

## Tecnologias

| Camada | Tecnologia |
|--------|-----------|
| Backend | Node.js + Express |
| Banco de dados | SQLite (`better-sqlite3`) |
| Frontend | React + Vite + Tailwind CSS |
| Autenticação | JWT + bcryptjs |
| 2FA | speakeasy (TOTP) |
| Documentos | docxtemplater + pizzip |

---

## Pré-requisitos

- [Node.js](https://nodejs.org/) v18 ou superior
- Windows 7 / 10 / 11 / Server 2016+

---

## Instalação

Clone o repositório e rode o instalador:

```bash
git clone https://github.com/MariolGotta/GerenciadorEsfera.git
cd GerenciadorEsfera
```

**Windows — duplo clique em:**

```
instalar.bat
```

Isso instala todas as dependências do backend e compila o frontend automaticamente.

---

## Como rodar

```
iniciar.bat
```

O sistema abrirá em **http://localhost:3000**

**Login padrão:**
```
Usuário: admin
Senha:   admin123
```

> Altere a senha do administrador no primeiro acesso em **Configurações → Segurança**.

---

## Estrutura do projeto

```
GerenciadorEsfera/
├── server/
│   ├── index.js              # Entrada do servidor Express
│   ├── database.js           # SQLite — tabelas e funções de acesso
│   ├── trello.js             # Polling do Trello via SSE
│   ├── docGenerator.js       # Geração de documentos Word
│   ├── routes/
│   │   ├── auth.js           # Login, troca de senha, TOTP
│   │   ├── clients.js        # CRUD de clientes
│   │   ├── users.js          # CRUD de usuários (admin)
│   │   ├── documents.js      # Geração e download de documentos
│   │   ├── time.js           # Apontamento de horas
│   │   ├── trello.js         # Endpoints Trello
│   │   ├── wordpress.js      # Upload WordPress / ArqDrive
│   │   └── settings.js       # Configurações do sistema
│   └── middleware/
│       └── auth.js           # Middleware JWT
├── client/
│   └── src/
│       ├── pages/
│       │   ├── Clients/      # Cadastro e perfil de clientes
│       │   ├── Projects/     # Kanban Trello + histórico
│       │   ├── Documents/    # Geração de documentos
│       │   ├── Hours/        # Apontamento de horas
│       │   ├── Users/        # Gestão de usuários
│       │   └── Settings/     # Configurações
│       └── components/
├── templates/                # Templates .docx (não versionados)
├── documentos/               # Documentos gerados (não versionados)
├── esfera.db                 # Banco de dados (não versionado)
├── instalar.bat
├── compilar.bat
└── iniciar.bat
```

---

## Arquivos não incluídos no repositório

Por segurança, os seguintes itens **não estão no GitHub** e precisam ser criados/restaurados manualmente:

| Item | Motivo |
|------|--------|
| `esfera.db` | Contém dados de clientes e senhas — criado automaticamente na primeira execução |
| `templates/` | Documentos Word proprietários da empresa |
| `documentos/` | Arquivos gerados por cliente |
| `node_modules/` | Instalado via `instalar.bat` |

---

## Perfis de acesso

| Perfil | Permissões |
|--------|-----------|
| **Owner** | Acesso total — todas as configurações (Trello, WordPress, Armazenamento), usuários, relatório de horas, Google Authenticator |
| **Administrador** | Clientes, usuários, relatório de horas de todos os colaboradores — sem acesso às configurações de API |
| **Funcionário** | Clientes (leitura), projetos, apontamento das próprias horas, alteração da própria senha |
