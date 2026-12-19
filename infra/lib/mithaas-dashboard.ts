import { Duration } from "aws-cdk-lib";
import * as cw from "aws-cdk-lib/aws-cloudwatch";
import { Construct } from "constructs";
import { METRIC_NAMESPACE } from "../../shared/types";

/** CloudWatch dashboard reading custom metrics published by the backend `metric` action. */
export class MithaasDashboard extends Construct {
  public readonly dashboard: cw.Dashboard;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    const period = Duration.minutes(1);
    const metric = (name: string, statistic: string, label: string) =>
      new cw.Metric({ namespace: METRIC_NAMESPACE, metricName: name, statistic, period, label });

    this.dashboard = new cw.Dashboard(this, "Dashboard", { dashboardName: "Mithaas" });

    this.dashboard.addWidgets(
      new cw.GraphWidget({
        title: "Caption delay (ms) — p50 / p90",
        left: [
          metric("CaptionDelayMs", "p50", "p50"),
          metric("CaptionDelayMs", "p90", "p90"),
        ],
        width: 12,
      }),
      new cw.GraphWidget({
        title: "Partial delay (ms) — p50",
        left: [metric("PartialDelayMs", "p50", "p50")],
        width: 12,
      }),
    );
    this.dashboard.addWidgets(
      new cw.GraphWidget({
        title: "Wrong speaker (sum)",
        left: [metric("WrongSpeaker", "Sum", "WrongSpeaker")],
        width: 12,
      }),
      new cw.GraphWidget({
        title: "Duplicate captions (sum)",
        left: [metric("DuplicateCaption", "Sum", "DuplicateCaption")],
        width: 12,
      }),
    );
  }
}
