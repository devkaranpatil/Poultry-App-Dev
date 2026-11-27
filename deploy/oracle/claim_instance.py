"""Claim an Oracle Cloud Always Free Ampere server, retrying until capacity frees up.

Free regions often answer "Out of host capacity" for VM.Standard.A1.Flex. This script builds the network once
(VCN, internet gateway, public subnet, ports 22/80/443) and then asks for the server every RETRY_SECONDS until
Oracle has room. It stops when the server exists and prints its public IP.

Everything it creates is Always Free: one VCN, one internet gateway, one subnet, one A1.Flex server within the
4 OCPU / 24 GB allowance, and a 50 GB boot volume within the 200 GB allowance.

Needs: pip install oci, and ~/.oci/config with an API key (see docs/deploy.md).
Run:   python deploy/oracle/claim_instance.py --ssh-key ~/.ssh/kukkut_oracle.pub
"""

from __future__ import annotations

import argparse
import datetime as dt
import pathlib
import sys
import time

import oci

NAME = "kukkut"
SHAPE = "VM.Standard.A1.Flex"
VCN_CIDR = "10.0.0.0/16"
SUBNET_CIDR = "10.0.0.0/24"
OPEN_TCP_PORTS = (22, 80, 443)
RESULT_FILE = pathlib.Path.home() / ".oci" / "kukkut_instance.txt"


def log(message: str) -> None:
    print(f"[{dt.datetime.now():%Y-%m-%d %H:%M:%S}] {message}", flush=True)


def find_one(items, name):
    live = [i for i in items if i.display_name == name and i.lifecycle_state not in ("TERMINATED", "TERMINATING")]
    return live[0] if live else None


def ensure_network(net: oci.core.VirtualNetworkClient, compartment: str) -> str:
    """Return the public subnet's OCID, creating the VCN, gateway, route and subnet if missing."""
    vcn = find_one(net.list_vcns(compartment).data, f"{NAME}-vcn")
    if vcn is None:
        log("Creating the VCN")
        vcn = net.create_vcn(oci.core.models.CreateVcnDetails(
            compartment_id=compartment, cidr_blocks=[VCN_CIDR], display_name=f"{NAME}-vcn", dns_label=NAME,
        )).data
        vcn = oci.wait_until(net, net.get_vcn(vcn.id), "lifecycle_state", "AVAILABLE").data

    igw = find_one(net.list_internet_gateways(compartment, vcn_id=vcn.id).data, f"{NAME}-igw")
    if igw is None:
        log("Creating the internet gateway")
        igw = net.create_internet_gateway(oci.core.models.CreateInternetGatewayDetails(
            compartment_id=compartment, vcn_id=vcn.id, is_enabled=True, display_name=f"{NAME}-igw",
        )).data
        igw = oci.wait_until(net, net.get_internet_gateway(igw.id), "lifecycle_state", "AVAILABLE").data

    route_table = net.get_route_table(vcn.default_route_table_id).data
    if not any(r.network_entity_id == igw.id for r in route_table.route_rules):
        log("Routing 0.0.0.0/0 to the internet gateway")
        net.update_route_table(route_table.id, oci.core.models.UpdateRouteTableDetails(
            route_rules=route_table.route_rules + [oci.core.models.RouteRule(
                destination="0.0.0.0/0", destination_type="CIDR_BLOCK", network_entity_id=igw.id,
            )],
        ))

    security_list = net.get_security_list(vcn.default_security_list_id).data
    open_ports = {
        r.tcp_options.destination_port_range.min
        for r in security_list.ingress_security_rules
        if r.protocol == "6" and r.source == "0.0.0.0/0" and r.tcp_options and r.tcp_options.destination_port_range
    }
    missing = [p for p in OPEN_TCP_PORTS if p not in open_ports]
    if missing:
        log(f"Opening TCP ports {missing}")
        net.update_security_list(security_list.id, oci.core.models.UpdateSecurityListDetails(
            ingress_security_rules=security_list.ingress_security_rules + [
                oci.core.models.IngressSecurityRule(
                    protocol="6", source="0.0.0.0/0",
                    tcp_options=oci.core.models.TcpOptions(
                        destination_port_range=oci.core.models.PortRange(min=p, max=p)),
                ) for p in missing
            ],
            egress_security_rules=security_list.egress_security_rules,
        ))

    subnet = find_one(net.list_subnets(compartment, vcn_id=vcn.id).data, f"{NAME}-subnet")
    if subnet is None:
        log("Creating the public subnet")
        subnet = net.create_subnet(oci.core.models.CreateSubnetDetails(
            compartment_id=compartment, vcn_id=vcn.id, cidr_block=SUBNET_CIDR, display_name=f"{NAME}-subnet",
            dns_label="public", prohibit_public_ip_on_vnic=False,
        )).data
        subnet = oci.wait_until(net, net.get_subnet(subnet.id), "lifecycle_state", "AVAILABLE").data
    return subnet.id


def ubuntu_image(compute: oci.core.ComputeClient, compartment: str) -> str:
    images = compute.list_images(
        compartment, operating_system="Canonical Ubuntu", operating_system_version="24.04", shape=SHAPE,
        sort_by="TIMECREATED", sort_order="DESC",
    ).data
    images = [i for i in images if "Minimal" not in i.display_name]
    if not images:
        sys.exit("No Ubuntu 24.04 image for the A1 shape was found")
    log(f"Image: {images[0].display_name}")
    return images[0].id


def public_ip(compute, net, compartment: str, instance_id: str) -> str | None:
    for attachment in compute.list_vnic_attachments(compartment, instance_id=instance_id).data:
        ip = net.get_vnic(attachment.vnic_id).data.public_ip
        if ip:
            return ip
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--ssh-key", required=True, type=pathlib.Path, help="public SSH key for the ubuntu user")
    parser.add_argument("--ocpus", type=float, default=4)
    parser.add_argument("--memory-gb", type=float, default=24)
    parser.add_argument("--boot-gb", type=int, default=50)
    parser.add_argument("--retry-seconds", type=int, default=60)
    args = parser.parse_args()

    if args.ocpus > 4 or args.memory_gb > 24 or args.boot_gb > 200:
        sys.exit("Refusing: that is above the Always Free allowance (4 OCPU, 24 GB, 200 GB of disk)")

    config = oci.config.from_file()
    compartment = config["tenancy"]
    identity = oci.identity.IdentityClient(config)
    compute = oci.core.ComputeClient(config)
    net = oci.core.VirtualNetworkClient(config)

    existing = find_one(compute.list_instances(compartment).data, NAME)
    if existing:
        log(f"A server named {NAME} already exists ({existing.lifecycle_state}); nothing to do")
        return

    domain = identity.list_availability_domains(compartment).data[0].name
    subnet_id = ensure_network(net, compartment)
    image_id = ubuntu_image(compute, compartment)
    details = oci.core.models.LaunchInstanceDetails(
        compartment_id=compartment, availability_domain=domain, display_name=NAME, shape=SHAPE,
        shape_config=oci.core.models.LaunchInstanceShapeConfigDetails(
            ocpus=args.ocpus, memory_in_gbs=args.memory_gb),
        source_details=oci.core.models.InstanceSourceViaImageDetails(
            image_id=image_id, boot_volume_size_in_gbs=args.boot_gb),
        create_vnic_details=oci.core.models.CreateVnicDetails(subnet_id=subnet_id, assign_public_ip=True),
        metadata={"ssh_authorized_keys": args.ssh_key.expanduser().read_text().strip()},
    )

    attempt = 0
    wait = args.retry_seconds
    while True:
        attempt += 1
        try:
            instance = compute.launch_instance(details).data
            break
        except oci.exceptions.ServiceError as error:
            if "capacity" in error.message.lower():
                log(f"Attempt {attempt}: out of capacity, trying again in {wait} s")
                wait = args.retry_seconds
            elif error.status == 429:
                wait = min(wait * 2, 600)
                log(f"Attempt {attempt}: rate limited, trying again in {wait} s")
            else:
                sys.exit(f"Attempt {attempt}: stopped on an unexpected error: {error.status} {error.code} {error.message}")
        except (oci.exceptions.RequestException, ConnectionError) as error:
            log(f"Attempt {attempt}: network problem ({error.__class__.__name__}), trying again in {wait} s")
        time.sleep(wait)

    log(f"Got it on attempt {attempt}. Waiting for the server to start")
    oci.wait_until(compute, compute.get_instance(instance.id), "lifecycle_state", "RUNNING", max_wait_seconds=900)
    ip = public_ip(compute, net, compartment, instance.id)
    RESULT_FILE.write_text(f"instance={instance.id}\npublic_ip={ip}\n")
    log(f"RUNNING. Public IP: {ip}. Saved to {RESULT_FILE}")
    log(f"Connect with: ssh -i ~/.ssh/kukkut_oracle ubuntu@{ip}")


if __name__ == "__main__":
    main()
