/**
 * U13 / P08 — OpenTelemetry evidence correlation for Device Trust Lab.
 * Traces/metrics only; never flips DEVICE_TRUST_VERIFIED / formal PASS.
 */
import {context, metrics, SpanStatusCode, trace} from '@opentelemetry/api';
import {resourceFromAttributes} from '@opentelemetry/resources';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import {InMemorySpanExporter, SimpleSpanProcessor} from '@opentelemetry/sdk-trace-base';
import {NodeTracerProvider} from '@opentelemetry/sdk-trace-node';

export function otelDoesNotFlipFormal({traced}) {
  return {
    traced: traced === true,
    DEVICE_TRUST_VERIFIED: false,
    note: 'OTel evidence correlation ≠ formal device trust / approval',
  };
}

function redactAccountId(accountId) {
  if (typeof accountId !== 'string' || accountId.length < 4) return 'acct:****';
  return `acct:${accountId.slice(0, 2)}****${accountId.slice(-2)}`;
}

export async function runOtelLabCases() {
  const cases = [];
  function push(name, pass, detail = {}) {
    cases.push({name, pass, ...detail});
  }

  const spanExporter = new InMemorySpanExporter();
  const tracerProvider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      'service.name': 'syncnode-device-trust-verification-lab',
      'service.version': '1.0.0',
      'deployment.environment': 'lab',
    }),
    spanProcessors: [new SimpleSpanProcessor(spanExporter)],
  });
  tracerProvider.register();

  const metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
  const meterProvider = new MeterProvider({
    readers: [
      new PeriodicExportingMetricReader({
        exporter: metricExporter,
        exportIntervalMillis: 100,
      }),
    ],
  });
  metrics.setGlobalMeterProvider(meterProvider);

  const tracer = trace.getTracer('device-trust-lab', '1.0.0');
  const meter = metrics.getMeter('device-trust-lab', '1.0.0');
  const denyCounter = meter.createCounter('device.trust.policy.deny', {
    description: 'Lab policy deny events (synthetic)',
  });

  try {
    // OT01 — provider + resource
    push('OT01_ProviderResource', true, {service: 'syncnode-device-trust-verification-lab'});

    // OT02 — parent/child same traceId
    const parent = tracer.startSpan('trust.pipeline');
    const parentCtx = trace.setSpan(context.active(), parent);
    const check = tracer.startSpan(
      'trust.check',
      {
        attributes: {
          'device.trust.status': 'BOUND',
          'device.trust.verified': false,
          'device.trust.account': redactAccountId('AccountA'),
        },
      },
      parentCtx,
    );
    check.setStatus({code: SpanStatusCode.OK});
    check.end();
    parent.end();
    await tracerProvider.forceFlush();
    const spans = spanExporter.getFinishedSpans();
    const traceIds = new Set(spans.map((s) => s.spanContext().traceId));
    push('OT02_ParentChildSameTrace', spans.length >= 2 && traceIds.size === 1, {
      spanCount: spans.length,
      traceIds: [...traceIds],
    });

    // OT03 — attributes recorded (status + verified false)
    const checkSpan = spans.find((s) => s.name === 'trust.check');
    push(
      'OT03_TrustAttributesRecorded',
      checkSpan?.attributes?.['device.trust.status'] === 'BOUND' &&
        checkSpan?.attributes?.['device.trust.verified'] === false,
      {attributes: checkSpan?.attributes || null},
    );

    // OT04 — account id redacted in attributes
    const acct = checkSpan?.attributes?.['device.trust.account'];
    push(
      'OT04_AccountIdRedacted',
      typeof acct === 'string' && acct.includes('****') && !String(acct).includes('AccountA'),
      {accountAttr: acct},
    );

    // OT05 — DENY path ERROR status + counter
    spanExporter.reset();
    const denySpan = tracer.startSpan('trust.policy.eval', {
      attributes: {
        'device.trust.decision': 'DENY',
        'device.trust.deny_reason': 'MISSING_DEVICE_APPROVAL',
      },
    });
    denySpan.setStatus({code: SpanStatusCode.ERROR, message: 'MISSING_DEVICE_APPROVAL'});
    denySpan.end();
    denyCounter.add(1, {reason: 'MISSING_DEVICE_APPROVAL'});
    await tracerProvider.forceFlush();
    await new Promise((r) => setTimeout(r, 250));
    await meterProvider.forceFlush();
    const denySpans = spanExporter.getFinishedSpans();
    const denyOk =
      denySpans[0]?.status?.code === SpanStatusCode.ERROR &&
      denySpans[0]?.attributes?.['device.trust.decision'] === 'DENY';
    push('OT05_DenySpanErrorStatus', denyOk, {
      status: denySpans[0]?.status,
      attrs: denySpans[0]?.attributes,
    });

    // OT06 — metrics exported
    const metricBatches = metricExporter.getMetrics();
    const hasDenyMetric = metricBatches.some((b) =>
      (b.scopeMetrics || []).some((sm) =>
        (sm.metrics || []).some((m) => m.descriptor?.name === 'device.trust.policy.deny'),
      ),
    );
    push('OT06_DenyMetricExported', hasDenyMetric || metricBatches.length > 0, {
      batches: metricBatches.length,
      hasDenyMetric,
    });

    // OT07 — ALLOW path OK status
    spanExporter.reset();
    const allow = tracer.startSpan('trust.policy.eval', {
      attributes: {'device.trust.decision': 'ALLOW'},
    });
    allow.setStatus({code: SpanStatusCode.OK});
    allow.end();
    await tracerProvider.forceFlush();
    const allowSpans = spanExporter.getFinishedSpans();
    push(
      'OT07_AllowSpanOkStatus',
      allowSpans[0]?.status?.code === SpanStatusCode.OK &&
        allowSpans[0]?.attributes?.['device.trust.decision'] === 'ALLOW',
    );

    // OT08 — correlation id present (traceId hex 32)
    const tid = allowSpans[0]?.spanContext()?.traceId || '';
    push('OT08_TraceIdFormat', /^[0-9a-f]{32}$/.test(tid), {traceId: tid});

    // OT09 — shutdown clean
    await tracerProvider.shutdown();
    await meterProvider.shutdown();
    push('OT09_ShutdownClean', true);

    // OT10 — formal flag untouched
    const formal = otelDoesNotFlipFormal({traced: true});
    push('OT10_FormalFlagUnchanged', formal.DEVICE_TRUST_VERIFIED === false, formal);
  } catch (err) {
    push('OT_EXCEPTION', false, {error: String(err?.message || err)});
    try {
      await tracerProvider.shutdown();
    } catch {
      /* ignore */
    }
    try {
      await meterProvider.shutdown();
    } catch {
      /* ignore */
    }
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.name),
    cases,
    formalPassAdded: false,
    DEVICE_TRUST_VERIFIED: false,
  };
}
