export interface InventoryBatch {
  id: number;
  initial_quantity: number;
  remaining_quantity: number;
  unit_price: number;
  purchased_at: string;
}

export interface ProductStock {
  product_id: string;
  name: string;
  current_quantity: number;
  total_inventory_cost: number;
  average_cost_per_unit: number;
  active_batches: InventoryBatch[];
}

export interface InventorySummary {
  total_products: number;
  total_units_in_stock: number;
  total_inventory_value: number;
  total_units_sold: number;
  total_cogs: number;
  total_sales_count: number;
}

export interface KafkaStatus {
  status: 'connected' | 'connecting' | 'disconnected' | 'error' | 'not_configured';
  topic: string;
  groupId: string;
  processedCount: number;
  lastEventAt: string | null;
  lastError: string | null;
}

export interface OverviewResponse {
  summary: InventorySummary;
  products: ProductStock[];
  kafka: KafkaStatus;
}

export interface SaleAllocation {
  batch_id: number;
  quantity_taken: number;
  unit_price: number;
  cost: number;
}

export interface LedgerTransaction {
  ledger_id: string;
  record_id: number;
  event_type: 'purchase' | 'sale';
  product_id: string;
  quantity: number;
  unit_price: number;
  total_cost: number;
  event_timestamp: string;
  created_at: string;
  allocations: SaleAllocation[];
}

export interface FailedEvent {
  id: number;
  product_id: string | null;
  event_type: string | null;
  reason: string;
  created_at: string;
}

export interface LedgerResponse {
  transactions: LedgerTransaction[];
  failed_events: FailedEvent[];
}

export interface NewInventoryEventInput {
  product_id: string;
  event_type: 'purchase' | 'sale';
  quantity: number;
  unit_price?: number;
  timestamp?: string;
}
