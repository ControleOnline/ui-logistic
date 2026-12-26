import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Linking, ScrollView, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useStore} from '@store';
import {api} from '@controleonline/ui-common/src/api';
import {
  FULFILLMENT_BASE,
  PERIODS,
  TABS,
  errorMessage,
  formatDate,
  historyWindow,
  listParams,
  mergeReceipts,
  normalizeHistory,
  normalizeMarketplaces,
  normalizeShipments,
} from '@controleonline/ui-logistic/src/shared/fulfillmentShipments';
import useFulfillmentPalette from './palette';
import ShipmentCard from './ShipmentCard';
import {Button, Centered, Chip, Notice} from './ui';
import styles from './styles';

const TAB_LABELS = {in_progress: 'Em andamento', processed: 'Processados', history: 'Histórico'};
const periodLabel = days => (days ? `${days} dias` : 'Tudo');

// "Envios para fulfillment" (ui-logistic#59): shipments of the company to the marketplaces' fulfillment warehouses.
// Only Mercado Livre Full has an integration; the others are listed as "em breve" and never show data.
export default function FulfillmentShipmentsPage({navigation}) {
  const colors = useFulfillmentPalette();
  const {currentCompany} = useStore('people')?.getters || {};
  const companyId = currentCompany?.id;

  const [marketplaces, setMarketplaces] = useState(normalizeMarketplaces(null));
  const [marketplace, setMarketplace] = useState('all');
  const [tab, setTab] = useState(TABS[0]);
  const [days, setDays] = useState(90);
  const [state, setState] = useState({status: 'loading', items: [], total: 0});
  const [history, setHistory] = useState({status: 'idle', receipts: [], nextOffset: null, windowIndex: 0, errors: [], message: ''});

  const selected = marketplaces.find(m => m.key === marketplace);
  const comingSoon = selected && !selected.available;
  const mercadoLivre = marketplaces.find(m => m.key === 'mercadolivre');

  useEffect(() => {
    let alive = true;
    api.fetch(`${FULFILLMENT_BASE}/marketplaces`).then(payload => alive && setMarketplaces(normalizeMarketplaces(payload))).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const loadShipments = useCallback(async () => {
    if (!companyId) return setState({status: 'no-company', items: [], total: 0});
    setState(previous => ({...previous, status: 'loading'}));
    try {
      const payload = await api.fetch(`${FULFILLMENT_BASE}/shipments`, {params: listParams({companyId, tab, marketplace, days})});
      setState({status: 'ready', ...normalizeShipments(payload)});
    } catch (error) {
      setState({status: 'error', items: [], total: 0, message: errorMessage(error)});
    }
  }, [companyId, tab, marketplace, days]);

  const loadHistory = useCallback(
    async ({windowIndex = 0, offset = 0, append = false} = {}) => {
      if (!companyId) return;
      setHistory(previous => ({...previous, status: 'loading', windowIndex, receipts: append ? previous.receipts : []}));
      const {date_from, date_to} = historyWindow(windowIndex);
      try {
        const payload = await api.fetch(`${FULFILLMENT_BASE}/history`, {params: {provider_id: companyId, marketplace: 'mercadolivre', date_from, date_to, offset}});
        const page = normalizeHistory(payload);
        setHistory(previous => ({
          status: 'ready',
          receipts: append ? mergeReceipts(previous.receipts, page.receipts) : page.receipts,
          nextOffset: page.nextOffset,
          windowIndex,
          errors: page.errors,
          message: '',
        }));
      } catch (error) {
        setHistory(previous => ({...previous, status: 'error', message: errorMessage(error)}));
      }
    },
    [companyId],
  );

  useEffect(() => {
    if (tab !== 'history' && !comingSoon) loadShipments();
  }, [tab, comingSoon, loadShipments]);

  useEffect(() => {
    if (tab === 'history' && !comingSoon) loadHistory();
  }, [tab, comingSoon, loadHistory]);

  useEffect(() => navigation?.addListener?.('focus', () => tab !== 'history' && !comingSoon && loadShipments()), [navigation, tab, comingSoon, loadShipments]);

  const openShipment = shipment => navigation?.navigate?.('FulfillmentShipmentDetailPage', {id: shipment.id});
  const openPanel = () => mercadoLivre?.panel_url && Linking.openURL(mercadoLivre.panel_url);

  const renderShipments = () => {
    if (state.status === 'loading') return <Centered><ActivityIndicator color={colors.primary} /><Text style={[styles.cardText, {color: colors.textSecondary}]}>Carregando envios...</Text></Centered>;
    if (state.status === 'no-company') return <Centered><Text style={[styles.cardText, {color: colors.error}]}>Selecione uma empresa.</Text></Centered>;
    if (state.status === 'error') {
      return (
        <Centered>
          <Text style={[styles.cardText, {color: colors.error}]}>{state.message || 'Não foi possível carregar os envios.'}</Text>
          <Button label="Tentar de novo" kind="secondary" colors={colors} onPress={loadShipments} />
        </Centered>
      );
    }
    if (!state.items.length) {
      return (
        <Centered>
          <Text style={[styles.cardText, {color: colors.textSecondary}]}>
            {tab === 'processed' ? 'Nenhum envio processado neste período.' : 'Nenhum envio em andamento. Registre um novo envio ou veja o histórico do Mercado Livre.'}
          </Text>
        </Centered>
      );
    }
    return state.items.map(shipment => <ShipmentCard key={shipment.id} shipment={shipment} colors={colors} onOpen={openShipment} />);
  };

  const renderHistory = () => (
    <>
      <Text style={[styles.cardText, {color: colors.textSecondary}]}>
        Recebimentos que o Mercado Livre já registrou no Full, inclusive de envios feitos antes desta tela. Lidos das operações de estoque (60 dias por vez); o ML não lista os envios de reposição por API.
      </Text>
      {history.status === 'error' ? (
        <Notice colors={colors} tone="error">
          <Text style={[styles.cardText, {color: colors.text}]}>{history.message || 'Não foi possível ler o histórico do Mercado Livre.'}</Text>
        </Notice>
      ) : null}
      {history.receipts.map(receipt => (
        <View key={receipt.key} testID={`fulfillment-receipt-${receipt.key}`} style={[styles.card, {borderColor: colors.border, backgroundColor: colors.surface}]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, {color: colors.text}]}>{receipt.reference ? `Recebimento ${receipt.reference}` : 'Recebimento'}</Text>
            <Text style={[styles.cardText, {color: colors.textSecondary}]}>{`${formatDate(receipt.date)} · ${receipt.units} unidade(s)`}</Text>
          </View>
          {receipt.products.map(product => (
            <Text key={product.inventory_id} style={[styles.cardText, {color: colors.text}]}>
              {`${product.units} × ${product.title || product.sku || product.inventory_id}${product.sku ? ` (${product.sku})` : ''}`}
            </Text>
          ))}
        </View>
      ))}
      {history.status === 'loading' ? <Centered><ActivityIndicator color={colors.primary} /></Centered> : null}
      {history.status === 'ready' && !history.receipts.length ? (
        <Centered><Text style={[styles.cardText, {color: colors.textSecondary}]}>Nenhum recebimento neste período para os produtos lidos.</Text></Centered>
      ) : null}
      {history.errors.length ? <Text style={[styles.cardText, {color: colors.warning}]}>{`${history.errors.length} produto(s) não puderam ser lidos no Mercado Livre.`}</Text> : null}
      <View style={styles.actions}>
        {history.nextOffset !== null && history.status !== 'loading' ? (
          <Button label="Ler mais produtos" kind="secondary" colors={colors} onPress={() => loadHistory({windowIndex: history.windowIndex, offset: history.nextOffset, append: true})} />
        ) : null}
        {historyWindow(history.windowIndex).hasOlder && history.status !== 'loading' ? (
          <Button label="Período anterior (60 dias)" kind="secondary" colors={colors} onPress={() => loadHistory({windowIndex: history.windowIndex + 1})} />
        ) : null}
      </View>
    </>
  );

  return (
    <SafeAreaView style={[styles.safeArea, {backgroundColor: colors.background}]} edges={['left', 'right']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} testID="fulfillment-shipments-page">
        <View style={styles.headerRow}>
          <Text accessibilityRole="header" style={[styles.title, {color: colors.text}]}>Envios para fulfillment</Text>
          <View style={{flex: 1}} />
          <Button label="Novo envio" colors={colors} testID="fulfillment-new" disabled={comingSoon || !companyId} onPress={() => navigation?.navigate?.('FulfillmentShipmentFormPage', {marketplace: marketplace === 'all' ? 'mercadolivre' : marketplace})} />
        </View>
        <Text style={[styles.subtitle, {color: colors.textSecondary}]}>
          Acompanhe os envios em andamento e já processados de cada marketplace, registre um novo envio e imprima a documentação.
        </Text>

        <View style={styles.chips} accessibilityRole="tablist">
          <Chip label="Todos" selected={marketplace === 'all'} colors={colors} onPress={() => setMarketplace('all')} testID="fulfillment-marketplace-all" />
          {marketplaces.map(m => (
            <Chip key={m.key} label={m.name} sub={m.available ? null : 'em breve'} selected={marketplace === m.key} colors={colors} onPress={() => setMarketplace(m.key)} testID={`fulfillment-marketplace-${m.key}`} />
          ))}
        </View>

        {comingSoon ? (
          <Notice colors={colors} tone="info" title={`${selected.name}: em breve`}>
            <Text style={[styles.cardText, {color: colors.text}]}>Esta integração ainda não existe, então a tela não mostra nenhum dado desse marketplace. Quando a API estiver ligada, os envios aparecem aqui.</Text>
          </Notice>
        ) : (
          <>
            {mercadoLivre ? (
              <Notice colors={colors} tone="warning" title="Mercado Livre Full: agendamento no painel do ML">
                <Text style={[styles.cardText, {color: colors.text}]}>
                  O Mercado Livre ainda não tem API para criar ou agendar o envio de reposição. Aqui você escolhe os produtos, registra o envio e imprime a lista de conferência e as etiquetas; o agendamento do envio é feito no painel do ML, e o número dele é informado depois neste envio.
                </Text>
                {mercadoLivre.panel_url ? <Button label="Abrir painel do Mercado Livre" kind="secondary" colors={colors} onPress={openPanel} /> : null}
              </Notice>
            ) : null}

            <View style={styles.chips} accessibilityRole="tablist">
              {TABS.map(item => (
                <Chip key={item} label={TAB_LABELS[item]} selected={tab === item} colors={colors} onPress={() => setTab(item)} testID={`fulfillment-tab-${item}`} />
              ))}
            </View>
            {tab !== 'history' ? (
              <View style={styles.chips}>
                {PERIODS.map(p => (
                  <Chip key={p} label={periodLabel(p)} selected={days === p} colors={colors} onPress={() => setDays(p)} testID={`fulfillment-period-${p}`} />
                ))}
              </View>
            ) : null}
            {tab === 'history' ? renderHistory() : renderShipments()}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
