export const reportReasons = {
  FRAUD: '사기 또는 허위 정보',
  ABUSE: '욕설 또는 괴롭힘',
  PROHIBITED_ITEM: '거래 금지 물품',
  SPAM: '광고 또는 도배',
  OTHER: '기타',
};

export type ReportReason = keyof typeof reportReasons;
