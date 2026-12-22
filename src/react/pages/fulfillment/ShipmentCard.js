import React from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import {formatDate, shipmentTitle, stageMeta} from '@controleonline/ui-logistic/src/shared/fulfillmentShipments';
import {Badge} from './ui';
import styles from './styles';

// One shipment of the list: marketplace + number, date, stage, products/units (sent x received) and destination.
export default function ShipmentCard({shipment, colors, onOpen}) {
  const meta = stageMeta(shipment.stage);
  const received = shipment.received_units === null || shipment.received_units === undefined ? null : shipment.received_units;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      testID={`fulfillment-shipment-${shipment.id}`}
      onPress={() => onOpen(shipment)}
      style={[styles.card, {borderColor: colors.border, backgroundColor: colors.surface}]}>
      <View style={styles.cardHeader}>
        <Text style={[styles.cardTitle, {color: colors.text}]}>{shipmentTitle(shipment)}</Text>
        <Badge label={meta.label} tone={meta.tone} colors={colors} />
      </View>
      <Text style={[styles.cardText, {color: colors.textSecondary}]}>
        {`${formatDate(shipment.date)} · ${shipment.products} produto(s) · ${shipment.units} unidade(s) enviada(s)`}
        {received !== null ? ` · ${received} recebida(s)` : ''}
      </Text>
      {shipment.destination ? <Text style={[styles.cardText, {color: colors.textSecondary}]}>{`Destino: ${shipment.destination}`}</Text> : null}
      {shipment.note ? <Text style={[styles.cardText, {color: colors.text}]}>{shipment.note}</Text> : null}
    </TouchableOpacity>
  );
}
