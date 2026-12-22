// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLogState } from '../hooks/useLogState';
import { RouteHistory } from './RouteHistory';

function Log() {
  const [page, setPage] = useLogState('page', 1);
  const [query, setQuery] = useLogState('query', '');
  const [category, setCategory] = useLogState('category', 'all');
  const navigate = useNavigate();
  return <>
    <output>{[page, query, category].join('/')}</output>
    <button id="filter" onClick={() => { setPage(3); setQuery('steady'); setCategory('row'); }} />
    <button id="detail" onClick={() => navigate('/workout/1')} />
    <button id="fresh" onClick={() => navigate('/')} />
  </>;
}

function Back() {
  const navigate = useNavigate();
  return <button id="back" onClick={() => navigate(-1)} />;
}

let root: Root;
let resize: () => void;
let observed: Element;
let maxScroll: number;
const render = (ownerId: string) => act(() => {
  root.render(<MemoryRouter><RouteHistory ownerId={ownerId}>
    <main id="main-content"><Routes><Route path="/" element={<Log />} /><Route path="/workout/1" element={<Back />} /></Routes></main>
  </RouteHistory></MemoryRouter>);
});
const click = (id: string) => act(() => { document.getElementById(id)!.click(); });
const filters = () => document.querySelector('output')?.textContent;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe(element: Element) { observed = element; }
    disconnect() {}
  });
  maxScroll = 0;
  vi.stubGlobal('scrollY', 0);
  vi.stubGlobal('scrollTo', ({ top }: ScrollToOptions) => { vi.stubGlobal('scrollY', Math.min(top ?? 0, maxScroll)); });
  root = createRoot(document.body.appendChild(document.createElement('div')));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('opens detail at the top and restores filters and scroll after the list loads', async () => {
  await render('one');
  await click('filter');
  vi.stubGlobal('scrollY', 640);
  window.dispatchEvent(new Event('scroll'));
  await click('detail');
  expect(window.scrollY).toBe(0);
  await click('back');
  expect(filters()).toBe('3/steady/row');
  expect(observed).toBe(document.getElementById('main-content'));
  maxScroll = 1200;
  resize();
  expect(window.scrollY).toBe(640);
  await click('fresh');
  expect(filters()).toBe('1//all');
});

it('clears remembered filters on an account switch', async () => {
  await render('one');
  await click('filter');
  expect(filters()).toBe('3/steady/row');
  await render('two');
  expect(filters()).toBe('1//all');
});

it('focuses a late heading unless the user already moved focus', async () => {
  await render('one');
  await click('detail');
  const main = document.getElementById('main-content')!;
  const heading = document.createElement('h1');
  main.append(heading);
  await Promise.resolve();
  expect(document.activeElement).toBe(heading);
  heading.remove();
  await click('back');
  const filter = document.getElementById('filter')!;
  filter.focus();
  main.append(heading);
  await Promise.resolve();
  expect(document.activeElement).toBe(filter);
});
