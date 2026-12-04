package com.bone.procurement.transaction.domain;

/** 采购交易错误码（LLD 04 卷 §6）。 */
public final class ProcurementErrorCodes {

  public static final String VENDOR_NOT_ACTIVE = "31003";
  public static final String LEGAL_ENTITY_MISMATCH = "31004";
  public static final String PRICE_VALIDITY_OVERLAP = "31401";
  public static final String PO_AMOUNT_MISMATCH = "31402";
  public static final String TERMINAL_WRITE_BACK = "31403";
  public static final String GR_OVER_RECEIPT = "31404";
  public static final String PRICE_SNAPSHOT_MISSING = "31405";
  public static final String PR_AMOUNT_MISMATCH = "31406";
  public static final String CONTRACT_REQUIRED = "31407";
  public static final String PR_NOT_FOUND = "31408";
  public static final String PO_AMEND_ABOVE_ORIGINAL = "31409";
  public static final String PO_AMEND_AFTER_RECEIPT = "31410";
  public static final String PR_APPROVAL_FORBIDDEN = "31411";
  public static final String PR_APPROVER_UNKNOWN = "31412";
  public static final String PR_LINE_INVALID = "31413";
  public static final String CATALOG_ITEM_NOT_FOUND = "31414";
  public static final String CATALOG_ITEM_UNAVAILABLE = "31415";
  public static final String CATALOG_ITEM_DUPLICATE = "31416";
  public static final String CATALOG_ITEM_INVALID = "31417";
  public static final String CATALOG_CURRENCY_MISMATCH = "31418";
  public static final String CATALOG_BUNDLE_NOT_FOUND = "31419";
  public static final String CATALOG_BUNDLE_UNAVAILABLE = "31420";
  public static final String CATALOG_BUNDLE_DUPLICATE = "31421";
  public static final String CATALOG_BUNDLE_INVALID = "31422";
  public static final String PO_AMEND_REASON_REQUIRED = "31423";
  public static final String PR_ASSET_RECEIVER_REQUIRED = "31424";
  public static final String PR_ORIGINAL_NOT_FOUND = "31425";
  public static final String PR_CANCEL_NOT_CONFIRMED = "31426";
  public static final String INVALID_TRANSITION = "409";

  private ProcurementErrorCodes() {}
}
