/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    const stage = input?.stage ?? "dev";
    return {
      name: "persistence-api",
      removal: stage === "production" ? "retain" : "remove",
      protect: stage === "production",
      home: "aws",
      providers: {
        aws: {
          defaultTags: {
            tags: {
              App: "persistence-api",
              Stage: stage,
            },
          },
        },
      },
    };
  },
  async run() {
    // First: it only reaches functions made after it.
    const { giveEveryFunctionItsStage } = await import("./infra/stage");
    giveEveryFunctionItsStage();
    const api = await import("./infra/api");
    const web = await import("./infra/web");
    // SES email + SMTP creds. Self-guards: `email` is `undefined` on dev /
    // personal stages (no hosted zone), so nothing is provisioned there.
    const { email } = await import("./infra/email");
    // CloudWatch alarms + the SNS topic they publish to. Self-guards on the
    // stage name, so dev / personal stages provision nothing.
    const { alertsTopic } = await import("./infra/monitoring");
    const { togetherSocket } = await import("./infra/together");
    return {
      ...(togetherSocket ? { togetherWebSocketUrl: togetherSocket.url } : {}),
      api: api.coreAPI.url,
      web: $dev ? "http://localhost:5173" : web.frontend.url,
      // Subscribe an address to this once per stage — see infra/monitoring.ts.
      ...(alertsTopic ? { alertsTopicArn: alertsTopic.arn } : {}),
      // Non-secret SMTP config for the Supabase dashboard step. The password
      // is deliberately NOT an output — read it from SSM (SecureString):
      //   aws ssm get-parameter --with-decryption --region eu-west-2 \
      //     --name /persistence/<stage>/ses/smtp-password
      ...(email
        ? {
            emailSmtpHost: email.smtpHost,
            emailSmtpPort: email.smtpPort,
            emailSmtpUsername: email.smtpUsername,
            emailSender: email.sender,
            emailSenderName: email.senderName,
            emailSmtpUsernameParam: email.smtpUsernameParam,
            emailSmtpPasswordParam: email.smtpPasswordParam,
          }
        : {}),
    };
  },
});
