// Wrapper around the LogicProof ANTLR parser (src/parser/generated, MIT).
// Turns formula text into the canonical tree from src/core/formula.js.
import { CharStreams, CommonTokenStream, ParseTreeWalker } from 'antlr4';
import GrammarLexer from './generated/GrammarLexer.js';
import GrammarParser from './generated/GrammarParser.js';
import MyGrammarListener from './generated/MyGrammarListener.js';
import { F, T, numeral } from '../core/formula.js';
import { t } from '../platform/i18n.js';

export class ParseError extends Error {}

// ASCII notation -> symbols understood by the LogicProof grammar.
export function normalizeInput(text) {
  return text
    .replace(/_\|_/g, '⊥')
    .replace(/\|-/g, '⊢')
    .replace(/\/\\/g, '∧')
    .replace(/\\\//g, '∨')
    .replace(/<=>|<->/g, '⇔')
    .replace(/\bs0\b/g, 's(0)') // LogicProof writes s(0) as s0
    .trim();
}

function runParser(text) {
  const errors = [];
  const listener = {
    syntaxError: (_r, _s, _line, col, msg) => errors.push({ col, msg }),
    reportAmbiguity() {},
    reportAttemptingFullContext() {},
    reportContextSensitivity() {},
  };
  const lexer = new GrammarLexer(CharStreams.fromString(text));
  lexer.removeErrorListeners();
  lexer.addErrorListener(listener);
  const parser = new GrammarParser(new CommonTokenStream(lexer));
  parser.removeErrorListeners();
  parser.addErrorListener(listener);
  const tree = parser.formula();
  if (errors.length) {
    const { col } = errors[0];
    const rest = text.slice(col).trim();
    const why = !rest ? t('the formula ends too early (something is missing)') : t('unexpected "{ch}"', { ch: [...rest][0] });
    throw new ParseError(t('Syntax error at position {n}: {why}', { n: col + 1, why }));
  }
  const ast = new MyGrammarListener();
  ParseTreeWalker.DEFAULT.walk(ast, tree);
  return ast.stack.pop();
}

// LogicProof AST -> canonical formula.
function fromLogicProof(n) {
  switch (n.type) {
    case 'parenthesis':
      return fromLogicProof(n.value);
    case 'atom':
      if (n.value === '⊥') return F.bot();
      if (n.value === '⊤') return F.top();
      if (n.value && typeof n.value === 'object') return fromLogicProof(n.value);
      return F.atom(String(n.value));
    case 'relation':
    case 'constant':
    case 'variable':
    case 'number':
      return F.atom(String(n.name ?? n.value));
    case 'predicate':
      return F.atom(n.symbol?.name ?? n.symbol?.value ?? n.name, (n.terms || []).map(termOf));
    case 'equality': {
      const a = termOf(n.left), b = termOf(n.right);
      const op = n.operator || '=';
      if (op === '≠' || op === '!=' || op === '<>' || op === '/=') return F.not(F.eq(a, b));
      return F.atom(op === '=' ? '=' : op, [a, b]);
    }
    case 'negation': {
      let r = fromLogicProof(n.operand);
      for (let i = 0; i < (n.count || 1); i++) r = F.not(r);
      return r;
    }
    case 'conjunction':
      return F.and(fromLogicProof(n.left), fromLogicProof(n.right));
    case 'disjunction':
      return F.or(fromLogicProof(n.left), fromLogicProof(n.right));
    case 'implication':
      return F.imp(fromLogicProof(n.left), fromLogicProof(n.right));
    case 'forall':
      return F.all(String(n.variable), fromLogicProof(n.operand));
    case 'exists':
      return F.ex(String(n.variable), fromLogicProof(n.operand));
    default:
      throw new ParseError(t('Unsupported construct: {type}', { type: n.type }));
  }
}

function termOf(n) {
  switch (n.type) {
    case 'parenthesis': return termOf(n.value);
    case 'variable': return /^[a-zα-ω]/.test(n.name ?? n.value) ? T.v(n.name ?? n.value) : T.f(n.name ?? n.value);
    case 'constant': case 'relation': case 'number': {
      const name = String(n.value ?? n.name);
      return /^\d{1,3}$/.test(name) ? numeral(+name) : T.f(name);
    }
    case 'atom': return n.value && typeof n.value === 'object' ? termOf(n.value) : T.f(String(n.value));
    case 'successor': return T.f('s', [termOf(n.term)]);
    case 'addition': return T.f('+', [termOf(n.left), termOf(n.right)]);
    case 'multiplication': return T.f('*', [termOf(n.left), termOf(n.right)]);
    case 'function': return T.f(n.name, (n.terms || n.value || []).map(termOf));
    default: throw new ParseError(t('Unsupported term: {type}', { type: n.type }));
  }
}

const cache = new Map();

/** Parses a single formula. Throws ParseError. */
export function parseFormula(text) {
  const src = normalizeInput(text ?? '');
  if (!src) throw new ParseError(t('Empty formula'));
  if (cache.has(src)) return cache.get(src);
  if (src.includes('⇔')) throw new ParseError('Equivalence (<->) is not supported yet');
  const ast = runParser(src);
  if (!ast || Array.isArray(ast) || ast.type === 'sequent') {
    throw new ParseError(t('Expected a single formula'));
  }
  const f = fromLogicProof(ast);
  cache.set(src, f);
  return f;
}

/** Parses a single term such as x, 0, s(s(0)), x + y, f(a). Throws ParseError. */
export function parseTerm(text) {
  const src = normalizeInput(text ?? '');
  if (!src) throw new ParseError(t('Empty term'));
  let f;
  try {
    f = parseFormula(`XTERM(${src})`);
  } catch {
    throw new ParseError(t('Not a valid term'));
  }
  if (f.t !== 'atom' || f.args.length !== 1) throw new ParseError(t('Enter exactly one term'));
  return f.args[0];
}

/** Parses an eigenvariable name: a lowercase identifier. */
export function parseName(text) {
  const name = (text ?? '').trim();
  if (!/^[a-z][a-z0-9]*$/.test(name)) throw new ParseError(t('Use a lowercase name such as c, y or y1'));
  return name;
}

/** Parses a sequent "Γ ⊢ φ" or just "φ". */
export function parseSequent(text) {
  const src = normalizeInput(text);
  const i = src.indexOf('⊢');
  if (i < 0) return { assumptions: [], goal: parseFormula(src) };
  const left = src.slice(0, i).trim();
  return {
    assumptions: left ? splitTopLevel(left).map(parseFormula) : [],
    goal: parseFormula(src.slice(i + 1)),
  };
}

function splitTopLevel(s) {
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts.map(p => p.trim()).filter(Boolean);
}
