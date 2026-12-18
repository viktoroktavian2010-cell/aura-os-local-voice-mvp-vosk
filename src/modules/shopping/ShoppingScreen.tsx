import { useMemo, useState, type FormEvent } from 'react';
import type { ShoppingItem, ShoppingList } from '../../core/db/types';
import { CURRENCY_LABELS, SUPPORTED_CURRENCIES } from '../../core/currency';
import { auraUseCases } from '../../core/db/useCases';
import { useResource } from '../../shared/utils/useResource';
import { EmptyState, ErrorState, GlassCard, GoldButton, Modal } from '../../shared/ui';
import { ScreenHeading } from '../../shared/ui/ScreenHeading';
import { formatMoneyMinor, fromMinor, toMinor } from '../../shared/utils/format';

const load = async () => Promise.all([auraUseCases.listShoppingLists(), auraUseCases.listShoppingItems()]);
const currencies = SUPPORTED_CURRENCIES;
export function ShoppingScreen({ revision }: { revision: number }) {
  const resource = useResource(load, revision);
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState(''); const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('шт.'); const [price, setPrice] = useState(''); const [currency, setCurrency] = useState('USD');
  const [edit, setEdit] = useState<ShoppingItem | null>(null); const [notice, setNotice] = useState('');
  const lists = resource.data?.[0] ?? []; const allItems = resource.data?.[1] ?? [];
  const activeList = useMemo(() => lists.find(l => l.id === selectedId) ?? lists.find(l => !l.archived) ?? lists[0], [lists, selectedId]);
  const items = allItems.filter(item => item.listId === activeList?.id);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await auraUseCases.addShoppingItem(name, Number(quantity), unit, price ? toMinor(price) : null, currency);
      setName(''); setQuantity('1'); setUnit('шт.'); setPrice(''); setNotice('Товар добавлен.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось добавить товар.'); }
  };
  const createNext = async () => {
    const title = window.prompt('Название нового списка покупок', `Покупки ${new Date().toLocaleDateString('ru-RU')}`);
    if (!title?.trim()) return;
    try { const list = await auraUseCases.createShoppingList(title); setSelectedId(list.id); setNotice('Новый список создан; незавершённые позиции перенесены.'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось создать список.'); }
  };
  const saveEdit = async (e: FormEvent) => {
    e.preventDefault(); if (!edit) return;
    try { await auraUseCases.updateShoppingItem({ ...edit, name, quantity: Number(quantity), unit, estimatedPriceMinor: price ? toMinor(price) : null, currency }); setEdit(null); setNotice('Изменения сохранены.'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось изменить товар.'); }
  };
  const openEdit = (item: ShoppingItem) => { setEdit(item); setName(item.name); setQuantity(String(item.quantity)); setUnit(item.unit); setPrice(item.estimatedPriceMinor === null ? '' : fromMinor(item.estimatedPriceMinor)); setCurrency(item.currency); };
  const remove = async (item: ShoppingItem) => {
    if (!window.confirm(`Удалить «${item.name}» из списка?`)) return;
    try { await auraUseCases.deleteShoppingItem(item.id); setNotice('Товар удалён.'); } catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось удалить товар.'); }
  };
  const postPurchase = async (item: ShoppingItem) => {
    const total = item.estimatedPriceMinor === null ? 0 : Math.round(item.estimatedPriceMinor * item.quantity);
    if (!Number.isSafeInteger(total) || total <= 0) { setNotice('Добавьте корректную цену для создания расхода.'); return; }
    if (!window.confirm(`Создать отдельный расход «Финансы»: ${item.name}, ${formatMoneyMinor(total, item.currency)}? Отметка «Куплено» сама по себе расход не создаёт.`)) return;
    try { await auraUseCases.recordShoppingPurchase(item); setNotice('Расход создан в Финансы отдельным подтверждённым действием.'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось создать финансовую операцию.'); }
  };
  if (resource.error) return <><ScreenHeading eyebrow="DAILY / SHOPPING" title="Покупки" description="Локальные списки с управляемым переносом незавершённых позиций."/><ErrorState message={resource.error} onRetry={resource.retry}/></>;
  return <><ScreenHeading eyebrow="DAILY / SHOPPING" title="Покупки" description="Отметка покупки не создаёт расход; финансовая запись доступна отдельным действием с подтверждением."/>
    <div className="section-grid"><GlassCard className="panel-padding"><h2 className="section-title">Списки покупок</h2>
      <label className="field-label">Выберите список<select className="field" value={activeList?.id ?? ''} onChange={e => setSelectedId(e.target.value)}>{lists.map((list: ShoppingList) => <option key={list.id} value={list.id}>{list.title}{list.archived ? ' · архив' : ''}</option>)}</select></label>
      <div className="form-actions"><GoldButton onClick={() => void createNext()}>Новый список · перенести незавершённые</GoldButton></div><p className="field-hint">Завершённые позиции остаются в старом списке; новая копия получает только незакупленные позиции.</p>
    </GlassCard><GlassCard className="panel-padding"><h2 className="section-title">Добавить товар</h2><form className="form-stack" onSubmit={add}>
      <label className="field-label">Продукт<input className="field" value={name} onChange={e => setName(e.target.value)} placeholder="Название товара" maxLength={120} required/></label>
      <div className="form-row"><label className="field-label">Количество<input className="field" type="number" min="1" step="1" value={quantity} onChange={e => setQuantity(e.target.value)} required/></label><label className="field-label">Единица<input className="field" value={unit} onChange={e => setUnit(e.target.value)} maxLength={20} required/></label></div>
      <label className="field-label">Ориентировочная цена за единицу<input className="field" type="number" min="0.01" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="Необязательно"/></label>
      <label className="field-label">Валюта<select className="field" value={currency} onChange={e => setCurrency(e.target.value)}>{currencies.map(c => <option key={c} value={c}>{CURRENCY_LABELS[c]}</option>)}</select></label>
      <GoldButton type="submit">Добавить товар</GoldButton></form></GlassCard></div>
    {notice && <p className="notice" role="status">{notice}</p>}
    <GlassCard className="panel-padding" style={{ marginTop: 14 }}><h2 className="section-title">{activeList?.title ?? 'Список'} <span className="field-hint">{items.filter(i => !i.checked).length} осталось · {items.filter(i => i.checked).length} куплено</span></h2>
      {resource.loading ? <div className="loading-state" role="status" aria-live="polite">Загрузка списка…</div> : items.length === 0 ? <EmptyState title="Нет записей" description="Добавьте товары или создайте список покупок." icon="shopping"/> : <ul className="row-list">{items.sort((a,b) => a.order-b.order).map(item => <li className={`data-row ${item.checked ? 'is-checked' : ''}`} key={item.id}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}><input className="shop-check" type="checkbox" checked={item.checked} onChange={() => void auraUseCases.toggleShoppingItem(item.id)} aria-label={`${item.checked ? 'Снять отметку' : 'Отметить'}: ${item.name}`}/><div><strong>{item.name}</strong><small>{item.quantity} {item.unit}{item.estimatedPriceMinor !== null ? ` · ${formatMoneyMinor(item.estimatedPriceMinor * item.quantity, item.currency)}` : ''}{item.purchaseTransactionId ? ' · расход добавлен в «Финансы»' : ''}</small></div></div>
        <div className="form-actions"><GoldButton variant="quiet" onClick={() => openEdit(item)}>Изменить</GoldButton><GoldButton variant="danger" onClick={() => void remove(item)}>Удалить</GoldButton>{item.checked && !item.purchaseTransactionId && <GoldButton variant="secondary" onClick={() => void postPurchase(item)}>Создать расход…</GoldButton>}</div>
      </li>)}</ul>}
    </GlassCard>
    <Modal open={Boolean(edit)} title="Изменить товар" onClose={() => setEdit(null)}><form className="form-stack" onSubmit={saveEdit}><label className="field-label">Продукт<input className="field" value={name} onChange={e => setName(e.target.value)} required/></label><label className="field-label">Количество<input className="field" type="number" min="1" step="1" value={quantity} onChange={e => setQuantity(e.target.value)} required/></label><label className="field-label">Единица<input className="field" value={unit} onChange={e => setUnit(e.target.value)} required/></label><label className="field-label">Цена<input className="field" type="number" min="0.01" step="0.01" value={price} onChange={e => setPrice(e.target.value)}/></label><label className="field-label">Валюта<select className="field" value={currency} onChange={e => setCurrency(e.target.value)}>{edit?.currency === 'RUB' && <option value="RUB" disabled>RUB — старая запись</option>}{currencies.map(c=><option key={c} value={c}>{CURRENCY_LABELS[c]}</option>)}</select></label><GoldButton type="submit">Сохранить</GoldButton></form></Modal>
  </>;
}
