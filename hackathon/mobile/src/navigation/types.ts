import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  CompanionBook: undefined;
  Assets: undefined;
  Plans: {initial?: 'installment' | 'subscription' | 'loan'} | undefined;
  Portfolio: undefined;
  Annual: undefined;
  Claims: undefined;
  Wishes: undefined;
  Memories: undefined;
  Templates: undefined;
  Budget: undefined;
  CategoryManage: undefined;
  LedgerManage: undefined;
  Recurring: undefined;
  Goals: undefined;
  Data: undefined;
  AccountDetail: { accountId: number };
  TxDetail: { txId: number };
};

export type TabParamList = {
  Explore: undefined;
  Home: undefined;
  Transactions: undefined;
  Stats: { focus: { id: number | null; name: string; branch: boolean; nonce: number; month: string; ledgerId: number | null } } | undefined;
  Settings: undefined;
};
