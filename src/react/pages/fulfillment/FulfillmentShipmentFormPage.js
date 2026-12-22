import React, {useCallback, useEffect, useState} from 'react';
import {ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useStore} from '@store';
import {api} from '@controleonline/ui-common/src/api';
import {
  FULFILLMENT_BASE,
  createPayload,
  errorMessage,
  selectedLines,
  selectionFromProduct,
  selectionFromSuggestion,
  validateSelection,
} from '@controleonline/ui-logistic/src/shared/fulfillmentShipments';
import useFulfillmentPalette from './palette';
import {Button, Centered, Notice} from './ui';
import styles from './styles';

const ERRORS = {noItems: 'Escolha ao menos um produto.', badQuantity: 'Use quantidades inteiras maiores que zero.'};
const members = payload => (Array.isArray(payload) ? payload : payload?.['hydra:member'] || payload?.member || []);

// New shipment (ui-logistic#59): starts from the Mercado Livre replenishment suggestion, lets the user add any product and
// change quantities, then registers the shipment. Scheduling in the marketplace panel is done there (no public API).
export default function FulfillmentShipmentFormPage({navigation, route}) {
  const colors = useFulfillmentPalette();
  const {currentCompany} = useStore('people')?.getters || {};
  const companyId = currentCompany?.id;
  const marketplace = route?.params?.marketplace || 'mercadolivre';

  const [suggestions, setSuggestions] = useState({status: 'loading', rows: [], nextOffset: null, message: ''});
  const [selection, setSelection] = useState({});
  const [search, setSearch] = useState('');
  const [found, setFound] = useState([]);
  const [note, setNote] = useState('');
  const [externalCode, setExternalCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadSuggestions = useCallback(
    async (offset = 0) => {
      if (!companyId) return;
      setSuggestions(previous => ({...previous, status: 'loading'}));
      try {
        const payload = await api.fetch(`${FULFILLMENT_BASE}/suggestions`, {params: {provider_id: companyId, marketplace, limit: 50, offset}});
        const rows = (payload?.suggestions || []).filter(row => row.product_id);
        const total = Number(payload?.paging?.total || 0);
        setSuggestions(previous => ({status: 'ready', rows: offset ? [...previous.rows, ...rows] : rows, nextOffset: offset + 50 < total ? offset + 50 : null, message: ''}));
      } catch (e) {
        setSuggestions(previous => ({...previous, status: 'error', message: errorMessage(e)}));
      }
    },
    [companyId, marketplace],
  );

  useEffect(() => {
    loadSuggestions(0);
  }, [loadSuggestions]);

  useEffect(() => {
    const term = search.trim();
    if (term.length < 2 || !companyId) {
      setFound([]);
      return undefined;
    }
    let alive = true;
    const timer = setTimeout(() => {
      api
        .fetch('/products', {params: {product: term, company: companyId, active: 1, itemsPerPage: 15}})
        .then(payload => alive && setFound(members(payload)))
        .catch(() => alive && setFound([]));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [search, companyId]);

  const toggle = line => setSelection(previous => {
    const next = {...previous};
    if (next[line.productId]) delete next[line.productId];
    else next[line.productId] = line;
    return next;
  });
  const setQuantity = (productId, value) => setSelection(previous => ({...previous, [productId]: {...previous[productId], quantity: value.replace(/[^0-9]/g, '')}}));
  const useAllSuggestions = () => setSelection(previous => {
    const next = {...previous};
    suggestions.rows.filter(row => Number(row.suggested_quantity) > 0).forEach(row => {
      next[row.product_id] = next[row.product_id] || selectionFromSuggestion(row);
    });
    return next;
  });

  const lines = selectedLines(selection);
  const totalUnits = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  const problems = validateSelection(selection);

  const save = async () => {
    if (problems.length) return setError(ERRORS[problems[0]]);
    setSaving(true);
    setError('');
    try {
      const result = await api.fetch(`${FULFILLMENT_BASE}/shipments`, {method: 'POST', body: createPayload({companyId, marketplace, selection, note, externalCode})});
      navigation?.replace?.('FulfillmentShipmentDetailPage', {id: result?.shipment?.id});
    } catch (e) {
      setError(errorMessage(e) || 'Não foi possível registrar o envio.');
      setSaving(false);
    }
  };

  // A render function (not a component) so typing in the quantity does not remount the input.
  const renderRow = ({line, hint, selected}) => (
    <View key={line.productId} style={[styles.line, {borderBottomColor: colors.border}]} testID={`fulfillment-line-${line.productId}`}>
      <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{checked: selected}} onPress={() => toggle(line)} style={[styles.check, {borderColor: colors.primary, backgroundColor: selected ? colors.primary : 'transparent'}]}>
        {selected ? <Text style={{color: colors.onPrimary, fontWeight: '700'}}>✓</Text> : null}
      </TouchableOpacity>
      <View style={styles.lineMain}>
        <Text style={[styles.lineTitle, {color: colors.text}]}>{line.title}</Text>
        <Text style={[styles.lineMeta, {color: colors.textSecondary}]}>{[line.sku && `SKU ${line.sku}`, line.inventoryId && `ML ${line.inventoryId}`, hint].filter(Boolean).join(' · ')}</Text>
      </View>
      {selected ? (
        <TextInput
          accessibilityLabel={`Quantidade de ${line.title}`}
          keyboardType="number-pad"
          value={String(selection[line.productId]?.quantity ?? '')}
          onChangeText={value => setQuantity(line.productId, value)}
          style={[styles.qtyInput, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]}
        />
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, {backgroundColor: colors.background}]} edges={['left', 'right']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} testID="fulfillment-shipment-form">
        <Text accessibilityRole="header" style={[styles.title, {color: colors.text}]}>Novo envio para o Mercado Livre Full</Text>
        <Notice colors={colors} title="Como funciona">
          <Text style={[styles.cardText, {color: colors.text}]}>
            Escolha os produtos e as quantidades (a sugestão de reposição do Mercado Livre é o ponto de partida) e registre o envio. Depois imprima a lista de conferência e as etiquetas. O agendamento do envio no painel do Mercado Livre é feito lá, até o ML publicar uma API; volte aqui para informar o número do envio.
          </Text>
        </Notice>

        <View style={styles.headerRow}>
          <Text style={[styles.cardTitle, {color: colors.text}]}>Sugestão de reposição</Text>
          <View style={{flex: 1}} />
          <Button label="Usar toda a sugestão" kind="secondary" colors={colors} onPress={useAllSuggestions} disabled={!suggestions.rows.length} />
        </View>
        {suggestions.status === 'loading' ? <Centered><ActivityIndicator color={colors.primary} /></Centered> : null}
        {suggestions.status === 'error' ? (
          <Notice colors={colors} tone="error">
            <Text style={[styles.cardText, {color: colors.text}]}>{suggestions.message || 'Não foi possível ler a sugestão do Mercado Livre. Você ainda pode buscar os produtos abaixo.'}</Text>
          </Notice>
        ) : null}
        {suggestions.rows.map(row => {
          const line = selection[row.product_id] || selectionFromSuggestion(row);
          const hint = [row.suggested_quantity != null && `sugerido ${row.suggested_quantity}`, row.shipping_urgency && `urgência ${row.shipping_urgency}`].filter(Boolean).join(' · ');
          return renderRow({line, hint, selected: Boolean(selection[row.product_id])});
        })}
        {suggestions.nextOffset !== null ? <Button label="Mais sugestões" kind="secondary" colors={colors} onPress={() => loadSuggestions(suggestions.nextOffset)} /> : null}

        <Text style={[styles.cardTitle, {color: colors.text}]}>Outros produtos</Text>
        <TextInput
          testID="fulfillment-product-search"
          placeholder="Buscar produto por nome"
          placeholderTextColor={colors.textSecondary}
          value={search}
          onChangeText={setSearch}
          style={[styles.input, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]}
        />
        {found.map(product => {
          const line = selectionFromProduct(product);
          return Number.isInteger(line.productId) ? renderRow({line: selection[line.productId] || line, selected: Boolean(selection[line.productId])}) : null;
        })}

        <Text style={[styles.cardTitle, {color: colors.text}]}>Dados do envio</Text>
        <TextInput placeholder="Número do envio no painel do ML (opcional, pode informar depois)" placeholderTextColor={colors.textSecondary} value={externalCode} onChangeText={setExternalCode} style={[styles.input, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]} />
        <TextInput placeholder="Observação (opcional)" placeholderTextColor={colors.textSecondary} value={note} onChangeText={setNote} style={[styles.input, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]} />

        {error ? <Text style={[styles.cardText, {color: colors.error}]}>{error}</Text> : null}
        <Text style={[styles.cardText, {color: colors.textSecondary}]}>{`${lines.length} produto(s) · ${totalUnits} unidade(s)`}</Text>
        <View style={styles.actions}>
          <Button label={saving ? 'Registrando...' : 'Registrar envio'} colors={colors} onPress={save} disabled={saving || !companyId} testID="fulfillment-save" />
          <Button label="Cancelar" kind="secondary" colors={colors} onPress={() => navigation?.goBack?.()} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
