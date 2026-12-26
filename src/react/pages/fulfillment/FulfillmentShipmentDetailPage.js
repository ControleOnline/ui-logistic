import React, {useCallback, useEffect, useState} from 'react';
import {ActivityIndicator, Linking, ScrollView, Text, TextInput, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useStore} from '@store';
import {api} from '@controleonline/ui-common/src/api';
import {
  FULFILLMENT_BASE,
  divergenceOf,
  errorMessage,
  formatDate,
  logisticsForm,
  logisticsPayload,
  logisticsSummary,
  nextStageActions,
  receivedPayload,
  shipmentTitle,
  stageMeta,
  STAGES,
  TRANSPORTS,
  courierPayload,
  termState,
} from '@controleonline/ui-logistic/src/shared/fulfillmentShipments';
import {boxCount, productLabels} from '@controleonline/ui-logistic/src/shared/fulfillmentLabels';
import {
  buildBoxLabelsPdf,
  buildPackingListPdf,
  buildProductLabelsPdf,
  canPrintDocuments,
  downloadPdf,
  printHtml,
  printPdf,
} from './documents';
import useFulfillmentPalette from './palette';
import {Badge, Button, Centered, Chip, Notice} from './ui';
import styles from './styles';

const PANEL_URL = 'https://vendedores.mercadolivre.com.br/';

// Shipment detail (ui-logistic#59): products sent x received, stage actions, marketplace number and the documents to print.
export default function FulfillmentShipmentDetailPage({navigation, route}) {
  const colors = useFulfillmentPalette();
  const {currentCompany} = useStore('people')?.getters || {};
  const companyId = currentCompany?.id;
  const id = route?.params?.id;

  const [state, setState] = useState({status: 'loading', shipment: null, message: ''});
  const [externalCode, setExternalCode] = useState('');
  const [receiving, setReceiving] = useState(false);
  const [typed, setTyped] = useState({});
  const [boxes, setBoxes] = useState('1');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState({tone: 'info', text: ''});
  const [form, setForm] = useState(logisticsForm(null));
  const [courier, setCourier] = useState({name: '', cpf: '', plate: ''});
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const load = useCallback(async () => {
    if (!companyId || !id) return;
    try {
      const payload = await api.fetch(`${FULFILLMENT_BASE}/shipments/${id}`, {params: {provider_id: companyId}});
      setState({status: 'ready', shipment: payload.shipment, message: ''});
      setExternalCode(payload.shipment?.external_code || '');
      setForm(logisticsForm(payload.shipment));
      if (payload.shipment?.logistics?.volumes) setBoxes(String(payload.shipment.logistics.volumes));
    } catch (error) {
      setState({status: 'error', shipment: null, message: errorMessage(error)});
    }
  }, [companyId, id]);

  useEffect(() => {
    load();
  }, [load]);

  const shipment = state.shipment;

  const patch = async (body, doneText) => {
    setBusy('patch');
    setFeedback({tone: 'info', text: ''});
    try {
      const payload = await api.fetch(`${FULFILLMENT_BASE}/shipments/${id}`, {method: 'PATCH', body: {provider_id: companyId, ...body}});
      setState({status: 'ready', shipment: payload.shipment, message: ''});
      setExternalCode(payload.shipment?.external_code || '');
      setForm(logisticsForm(payload.shipment));
      if (payload.shipment?.logistics?.volumes) setBoxes(String(payload.shipment.logistics.volumes));
      setReceiving(false);
      setFeedback({tone: 'success', text: doneText});
    } catch (error) {
      setFeedback({tone: 'error', text: errorMessage(error) || 'Não foi possível salvar.'});
    } finally {
      setBusy('');
    }
  };

  const saveLogistics = () => {
    const body = logisticsPayload(form);
    if (body.error) return setFeedback({tone: 'error', text: body.error});
    patch(body, 'Coleta e NF-e salvas.');
  };

  const generateTerm = async () => {
    const body = courierPayload(courier);
    if (body.error) return setFeedback({tone: 'error', text: body.error});
    setBusy('term');
    setFeedback({tone: 'info', text: ''});
    try {
      const payload = await api.fetch(`${FULFILLMENT_BASE}/shipments/${id}/term`, {method: 'POST', body: {provider_id: companyId, ...body}});
      setConfirmRegenerate(false);
      await load();
      setFeedback({tone: 'success', text: `Termo pronto (versão ${payload?.term?.version || 1}).`});
      if (canPrintDocuments() && payload?.html) printHtml(payload.html);
    } catch (error) {
      setFeedback({tone: 'error', text: errorMessage(error) || 'Não foi possível gerar o termo.'});
    } finally {
      setBusy('');
    }
  };

  const printTerm = async () => {
    setBusy('term');
    try {
      const payload = await api.fetch(`${FULFILLMENT_BASE}/shipments/${id}/term`, {params: {provider_id: companyId}});
      printHtml(payload.html);
    } catch (error) {
      setFeedback({tone: 'error', text: errorMessage(error) || 'Não foi possível abrir o termo.'});
    } finally {
      setBusy('');
    }
  };

  const field = (name, label, props = {}) => (
    <View key={name}>
      <Text style={[styles.lineMeta, {color: colors.textSecondary}]}>{label}</Text>
      <TextInput
      testID={`fulfillment-${name}`}
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={colors.textSecondary}
      value={form[name]}
      onChangeText={value => setForm(previous => ({...previous, [name]: value}))}
      style={[styles.input, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]}
      {...props}
      />
    </View>
  );

  const confirmReceipt = () => {
    const received = receivedPayload(shipment.items, typed);
    if (!received) return setFeedback({tone: 'error', text: 'Use quantidades inteiras, zero ou maiores.'});
    patch({stage: 'received', received}, 'Recebimento registrado.');
  };

  const makeDocument = async (kind, action) => {
    setBusy(kind);
    setFeedback({tone: 'info', text: ''});
    try {
      let bytes;
      let name;
      if (kind === 'list') {
        bytes = await buildPackingListPdf(shipment, {companyName: currentCompany?.name || currentCompany?.alias || ''});
        name = `lista-conferencia-envio-${shipment.id}.pdf`;
      } else if (kind === 'products') {
        bytes = await buildProductLabelsPdf(shipment, {perUnit: true});
        name = `etiquetas-produto-envio-${shipment.id}.pdf`;
      } else {
        if (!boxCount(boxes)) throw new Error('Informe de 1 a 200 volumes.');
        bytes = await buildBoxLabelsPdf(shipment, boxes);
        name = `etiquetas-volume-envio-${shipment.id}.pdf`;
      }
      if (action === 'download') downloadPdf(bytes, name);
      else printPdf(bytes);
    } catch (error) {
      setFeedback({tone: 'error', text: error?.message || 'Não foi possível gerar o documento.'});
    } finally {
      setBusy('');
    }
  };

  if (state.status === 'loading') return <SafeAreaView style={[styles.safeArea, {backgroundColor: colors.background}]}><Centered><ActivityIndicator color={colors.primary} /></Centered></SafeAreaView>;
  if (state.status === 'error' || !shipment) {
    return (
      <SafeAreaView style={[styles.safeArea, {backgroundColor: colors.background}]}>
        <Centered>
          <Text style={[styles.cardText, {color: colors.error}]}>{state.message || 'Envio não encontrado.'}</Text>
          <Button label="Voltar" kind="secondary" colors={colors} onPress={() => navigation?.goBack?.()} />
        </Centered>
      </SafeAreaView>
    );
  }

  const meta = stageMeta(shipment.stage);
  const actions = nextStageActions(shipment.stage);
  const open = actions.canReceive;
  const divergences = divergenceOf(shipment);
  const printable = canPrintDocuments();
  const unitLabels = productLabels(shipment);

  return (
    <SafeAreaView style={[styles.safeArea, {backgroundColor: colors.background}]} edges={['left', 'right']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} testID="fulfillment-shipment-detail">
        <View style={styles.headerRow}>
          <Text accessibilityRole="header" style={[styles.title, {color: colors.text}]}>{shipmentTitle(shipment)}</Text>
          <Badge label={meta.label} tone={meta.tone} colors={colors} />
        </View>
        <Text style={[styles.subtitle, {color: colors.textSecondary}]}>
          {`Registrado em ${formatDate(shipment.date)} · destino: ${shipment.destination || 'depósito do marketplace'} · ${shipment.units} unidade(s)${shipment.received_units != null ? ` enviada(s), ${shipment.received_units} recebida(s)` : ''}`}
        </Text>
        {logisticsSummary(shipment) ? <Text style={[styles.subtitle, {color: colors.text}]} testID="fulfillment-logistics-summary">{logisticsSummary(shipment)}</Text> : null}
        {shipment.note ? <Text style={[styles.cardText, {color: colors.text}]}>{shipment.note}</Text> : null}
        {feedback.text ? <Notice colors={colors} tone={feedback.tone === 'error' ? 'error' : feedback.tone === 'success' ? 'success' : 'info'}><Text style={[styles.cardText, {color: colors.text}]}>{feedback.text}</Text></Notice> : null}

        {shipment.marketplace === 'mercadolivre' && open ? (
          <Notice colors={colors} title="Agendamento no painel do Mercado Livre">
            <Text style={[styles.cardText, {color: colors.text}]}>O ML ainda não tem API para criar o envio de reposição: agende o envio no painel do ML e informe aqui o número que ele gerar.</Text>
            <View style={styles.actions}>
              <Button label="Abrir painel do Mercado Livre" kind="secondary" colors={colors} onPress={() => Linking.openURL(PANEL_URL)} />
            </View>
            <TextInput
              testID="fulfillment-external-code"
              placeholder="Número do envio no Mercado Livre"
              placeholderTextColor={colors.textSecondary}
              value={externalCode}
              onChangeText={setExternalCode}
              style={[styles.input, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]}
            />
            <View style={styles.actions}>
              <Button label="Salvar número" colors={colors} disabled={busy === 'patch' || externalCode.trim() === (shipment.external_code || '')} onPress={() => patch({external_code: externalCode.trim()}, 'Número do envio salvo.')} />
            </View>
          </Notice>
        ) : null}

        <Text style={[styles.cardTitle, {color: colors.text}]}>Coleta e NF-e de transferência</Text>
        <View style={styles.chips}>
          {Object.entries(TRANSPORTS).map(([key, label]) => (
            <Chip key={key} label={label} selected={form.transport === key} colors={colors} onPress={() => setForm(previous => ({...previous, transport: previous.transport === key ? '' : key}))} testID={`fulfillment-transport-${key}`} />
          ))}
        </View>
        {field('pickup_date', 'Data da coleta (AAAA-MM-DD)')}
        {field('pickup_window', 'Horário da coleta (opcional)')}
        {field('origin', 'Sai de (ex.: Guarulhos)')}
        {field('destination_center', 'Centro logístico de destino (ex.: Perus)')}
        {field('volumes', 'Volumes (caixas)', {keyboardType: 'number-pad'})}
        {field('number', 'Número da NF-e de transferência', {keyboardType: 'number-pad'})}
        {field('series', 'Série', {keyboardType: 'number-pad'})}
        {field('key', 'Chave de acesso (44 dígitos)', {keyboardType: 'number-pad'})}
        {field('protocol', 'Protocolo de autorização', {keyboardType: 'number-pad'})}
        <View style={styles.actions}>
          <Button label="Salvar coleta e NF-e" colors={colors} disabled={busy === 'patch'} onPress={saveLogistics} testID="fulfillment-logistics-save" />
        </View>

        <Text style={[styles.cardTitle, {color: colors.text}]}>Produtos</Text>
        {shipment.items.map(item => (
          <View key={item.product_id} style={[styles.line, {borderBottomColor: colors.border}]}>
            <View style={styles.lineMain}>
              <Text style={[styles.lineTitle, {color: colors.text}]}>{item.title}</Text>
              <Text style={[styles.lineMeta, {color: colors.textSecondary}]}>
                {[item.sku && `SKU ${item.sku}`, (item.inventory_id || item.user_product_id) && `ML ${item.inventory_id || item.user_product_id}`, item.out_inventory_name && `origem ${item.out_inventory_name}`].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={[styles.lineTitle, {color: colors.text}]}>{`${item.quantity} un.`}</Text>
            {item.received_quantity != null ? (
              <Text style={[styles.lineTitle, {color: item.received_quantity === item.quantity ? colors.success : colors.error}]}>{`recebido ${item.received_quantity}`}</Text>
            ) : null}
            {receiving ? (
              <TextInput
                accessibilityLabel={`Recebido de ${item.title}`}
                keyboardType="number-pad"
                placeholder={String(item.quantity)}
                placeholderTextColor={colors.textSecondary}
                value={typed[item.product_id] ?? ''}
                onChangeText={value => setTyped(previous => ({...previous, [item.product_id]: value.replace(/[^0-9]/g, '')}))}
                style={[styles.qtyInput, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]}
              />
            ) : null}
          </View>
        ))}
        {divergences.length ? (
          <Notice colors={colors} tone="error" title="Divergências no recebimento">
            {divergences.map(item => (
              <Text key={item.product_id} style={[styles.cardText, {color: colors.text}]}>{`${item.title}: enviado ${item.quantity}, recebido ${item.received_quantity} (${item.difference > 0 ? '+' : ''}${item.difference})`}</Text>
            ))}
          </Notice>
        ) : null}

        {open ? (
          <>
            <Text style={[styles.cardTitle, {color: colors.text}]}>Andamento</Text>
            <View style={styles.actions}>
              {actions.moves.map(stage => (
                <Button key={stage} label={`Marcar: ${STAGES[stage].label}`} kind="secondary" colors={colors} disabled={busy === 'patch'} onPress={() => patch({stage}, `Envio marcado como ${STAGES[stage].label}.`)} testID={`fulfillment-stage-${stage}`} />
              ))}
              {receiving ? (
                <>
                  <Button label="Confirmar recebimento" colors={colors} disabled={busy === 'patch'} onPress={confirmReceipt} testID="fulfillment-receive-confirm" />
                  <Button label="Voltar" kind="secondary" colors={colors} onPress={() => setReceiving(false)} />
                </>
              ) : (
                <Button label="Registrar recebimento" colors={colors} onPress={() => setReceiving(true)} testID="fulfillment-receive" />
              )}
              <Button label="Cancelar envio" kind="secondary" colors={colors} disabled={busy === 'patch'} onPress={() => patch({stage: 'canceled'}, 'Envio cancelado.')} />
            </View>
            {receiving ? <Text style={[styles.cardText, {color: colors.textSecondary}]}>Deixe em branco o que chegou inteiro; informe a quantidade recebida onde houve diferença.</Text> : null}
          </>
        ) : null}

        <Text style={[styles.cardTitle, {color: colors.text}]}>Documentação</Text>
        {printable ? (
          <>
            <Text style={[styles.cardText, {color: colors.textSecondary}]}>
              Documentos internos do sistema. As etiquetas oficiais do Mercado Livre (código de barras do produto e etiqueta do volume com o número do envio) são impressas no painel do ML.
            </Text>
            <View style={styles.actions}>
              <Button label="Imprimir lista de conferência" colors={colors} disabled={Boolean(busy)} onPress={() => makeDocument('list', 'print')} testID="fulfillment-print-list" />
              <Button label="Baixar PDF" kind="secondary" colors={colors} disabled={Boolean(busy)} onPress={() => makeDocument('list', 'download')} />
            </View>
            <View style={styles.actions}>
              <Button label={`Imprimir etiquetas de produto (${unitLabels.labels.length})`} colors={colors} disabled={Boolean(busy)} onPress={() => makeDocument('products', 'print')} testID="fulfillment-print-products" />
              <Button label="Baixar PDF" kind="secondary" colors={colors} disabled={Boolean(busy)} onPress={() => makeDocument('products', 'download')} />
            </View>
            {unitLabels.truncated ? <Text style={[styles.cardText, {color: colors.warning}]}>Há mais unidades do que o limite de etiquetas por impressão; imprima o restante em outra remessa.</Text> : null}
            <View style={styles.actions}>
              <TextInput
                accessibilityLabel="Quantidade de volumes"
                keyboardType="number-pad"
                editable={!shipment.volume_labels?.length}
                value={boxes}
                onChangeText={value => setBoxes(value.replace(/[^0-9]/g, ''))}
                style={[styles.qtyInput, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]}
              />
              <Button label="Imprimir etiquetas de volume" colors={colors} disabled={Boolean(busy) || !boxCount(boxes)} onPress={() => makeDocument('boxes', 'print')} testID="fulfillment-print-boxes" />
              <Button label="Baixar PDF" kind="secondary" colors={colors} disabled={Boolean(busy) || !boxCount(boxes)} onPress={() => makeDocument('boxes', 'download')} />
            </View>
          </>
        ) : (
          <Text style={[styles.cardText, {color: colors.textSecondary}]}>A impressão dos documentos está disponível na versão web (gerente). Abra este envio no navegador.</Text>
        )}

        <Text style={[styles.cardTitle, {color: colors.text}]}>Termo de coleta do entregador</Text>
        {(() => {
          const term = termState(shipment);
          return (
            <View testID="fulfillment-term">
              <View style={styles.headerRow}>
                <Badge label={term.version ? `${term.label} · versão ${term.version}` : term.label} tone={term.tone} colors={colors} />
              </View>
              {term.key === 'no_invoice' ? (
                <Notice colors={colors} tone="warning" title="Falta a NF-e de transferência">
                  <Text style={[styles.cardText, {color: colors.text}]}>Preencha a NF-e no card "Coleta e NF-e de transferência" para gerar o termo.</Text>
                </Notice>
              ) : null}
              <Text style={[styles.cardText, {color: colors.textSecondary}]}>Entregador (opcional; em branco, o termo sai com linhas para preencher à mão).</Text>
              {[['name', 'Nome do entregador', 'default'], ['cpf', 'CPF', 'number-pad'], ['plate', 'Placa do veículo', 'default']].map(([key, label, keyboardType]) => (
                <View key={key}>
                <Text style={[styles.lineMeta, {color: colors.textSecondary}]}>{label}</Text>
                <TextInput
                  testID={`fulfillment-courier-${key}`}
                  accessibilityLabel={label}
                  placeholder={label}
                  placeholderTextColor={colors.textSecondary}
                  keyboardType={keyboardType}
                  autoCapitalize={key === 'plate' ? 'characters' : 'words'}
                  value={courier[key]}
                  onChangeText={value => setCourier(previous => ({...previous, [key]: value}))}
                  style={[styles.input, {borderColor: colors.border, color: colors.text, backgroundColor: colors.surface}]}
                />
                </View>
              ))}
              <View style={styles.actions}>
                {term.key === 'empty' || term.key === 'no_invoice' ? (
                  <Button label={busy === 'term' ? 'Gerando…' : 'Gerar termo'} colors={colors} disabled={!term.canGenerate || Boolean(busy)} onPress={generateTerm} testID="fulfillment-term-generate" />
                ) : (
                  <>
                    {printable ? <Button label="Ver e imprimir" colors={colors} disabled={Boolean(busy)} onPress={printTerm} testID="fulfillment-term-print" /> : null}
                    {confirmRegenerate ? (
                      <>
                        <Button label="Confirmar: gerar nova versão" kind="secondary" colors={colors} disabled={!term.canGenerate || Boolean(busy)} onPress={generateTerm} testID="fulfillment-term-regenerate-confirm" />
                        <Button label="Voltar" kind="secondary" colors={colors} onPress={() => setConfirmRegenerate(false)} />
                      </>
                    ) : (
                      <Button label="Gerar de novo" kind="secondary" colors={colors} disabled={!term.canGenerate || Boolean(busy)} onPress={() => setConfirmRegenerate(true)} testID="fulfillment-term-regenerate" />
                    )}
                  </>
                )}
              </View>
              {confirmRegenerate ? <Text style={[styles.cardText, {color: colors.textSecondary}]}>A versão atual fica no histórico do envio.</Text> : null}
            </View>
          );
        })()}

        <Text style={[styles.cardTitle, {color: colors.text}]}>Histórico do envio</Text>
        {shipment.history.map((entry, index) => (
          <Text key={`${entry.stage}-${index}`} style={[styles.cardText, {color: colors.textSecondary}]}>{`${formatDate(entry.at)} · ${stageMeta(entry.stage).label}`}</Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
