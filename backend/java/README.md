# Java backend migration

The Spring Boot replacement is being added in `java/` as a Maven multi-module
project. `cache-node` and `gateway-service` are separate applications, and
`common-library` will hold shared API contracts. React and the Python AI
service remain separate processes.

The migration is staged so each service can preserve its existing HTTP
contract before deployment switches over. The existing Node services remain
the active runtime until the Java cache node, gateway, Compose setup, and
operator instructions have all been migrated.

Build from this directory with `mvn verify`; run each application with
`mvn -pl cache-node spring-boot:run` or
`mvn -pl gateway-service spring-boot:run`. Java 21 and Maven 3.6.3 or newer
are required.
