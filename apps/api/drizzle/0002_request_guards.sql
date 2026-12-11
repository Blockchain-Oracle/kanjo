-- A request's price is locked when it is created (PLAN §2.2, S01 pre-mortem #1): the amount, the
-- rate it was priced at, the reference key and the cluster never change afterwards, whatever code
-- runs the update.
CREATE FUNCTION "requests_locked_fields"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.cluster IS DISTINCT FROM OLD.cluster
    OR NEW.fiat_currency IS DISTINCT FROM OLD.fiat_currency
    OR NEW.fiat_minor IS DISTINCT FROM OLD.fiat_minor
    OR NEW.rate IS DISTINCT FROM OLD.rate
    OR NEW.rate_source IS DISTINCT FROM OLD.rate_source
    OR NEW.rate_source_at IS DISTINCT FROM OLD.rate_source_at
    OR NEW.usdc_base IS DISTINCT FROM OLD.usdc_base
    OR NEW.rounding IS DISTINCT FROM OLD.rounding
    OR NEW.reference IS DISTINCT FROM OLD.reference
    OR NEW.recipient IS DISTINCT FROM OLD.recipient
    OR NEW.owner_wallet IS DISTINCT FROM OLD.owner_wallet
  THEN
    RAISE EXCEPTION 'request %: amount, rate, reference, recipient and cluster are locked', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "requests_locked_fields" BEFORE UPDATE ON "requests"
  FOR EACH ROW EXECUTE FUNCTION "requests_locked_fields"();
